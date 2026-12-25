import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Answers the way Brevo's documentation describes. No real account is used.
let calls, answer, brevo;
async function load(settings = {}) {
  const values = { BREVO_API_KEY: 'very-secret-key', BREVO_SENDER_EMAIL: 'hello@shop.test', BREVO_REPLY_DOMAIN: 'reply.shop.test', BREVO_WEBHOOK_SECRET: 'x'.repeat(32), ...settings };
  for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
  vi.resetModules();
  brevo = await import('../controllers/integrations/email/brevo.js');
}
beforeEach(async () => {
  calls = [];
  answer = () => Response.json({ messageId: '<1@brevo>' }, { status: 201 });
  vi.stubGlobal('fetch', async (url, { method, headers, body }) => {
    calls.push({ method, url: new URL(url), headers, body: body && JSON.parse(body) });
    return answer();
  });
  await load();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const message = { to: { email: 'ada@example.org', name: 'Ada Obi' }, replyTo: 'ticket-1@reply.shop.test', subject: 'S', text: 'Hi', key: 'key-1' };
const refuse = (status, code) => () => Response.json({ code, message: 'ada@example.org is bad' }, { status });

describe('Brevo', () => {
  it('is sent one email, marked so that it can be recognised', async () => {
    expect(await brevo.sendEmail(message)).toEqual({ messageId: '<1@brevo>' });
    expect(calls).toHaveLength(1);
    expect(calls[0].url.href).toBe('https://api.brevo.com/v3/smtp/email');
    expect(calls[0].headers['api-key']).toBe('very-secret-key');
    expect(calls[0].body).toEqual({
      sender: { email: 'hello@shop.test', name: 'Delivery updates' },
      to: [message.to],
      replyTo: { email: message.replyTo },
      subject: 'S',
      textContent: 'Hi',
      tags: ['key-1'],
      headers: { idempotencyKey: 'key-1' },
    });
  });

  it('gets only our own address while testing', async () => {
    await load({ EMAIL_TEST_TO: 'me@shop.test' });
    expect(brevo.mode).toBe('test_address');
    await brevo.sendEmail(message);
    expect(JSON.stringify(calls[0].body)).not.toContain('ada@example.org');
    expect(calls[0].body.to).toEqual([{ email: 'me@shop.test' }]);
  });

  it('counts a repeat as sent only when an earlier try may have worked', async () => {
    answer = refuse(400, 'duplicate_parameter');
    expect(await brevo.sendEmail({ ...message, retry: true })).toEqual({});
    await expect(brevo.sendEmail(message)).rejects.toMatchObject({ refused: true });
  });

  it('separates a refusal from not knowing, and keeps the customer out of the error', async () => {
    answer = refuse(401, 'unauthorized');
    const refused = await brevo.sendEmail(message).catch((e) => e);
    expect(refused).toMatchObject({ refused: true, message: 'Brevo answered 401 (unauthorized) to POST /v3/smtp/email' });
    answer = () => new Response('<html>', { status: 502 });
    expect((await brevo.sendEmail(message).catch((e) => e)).refused).toBe(false);
  });

  it('is asked whether an email was sent', async () => {
    answer = () => Response.json({ count: 2, transactionalEmails: [{ messageId: '<a>', tags: ['other'] }, { messageId: '<b>', tags: ['key-1'] }] });
    expect(await brevo.findSentEmail(message)).toEqual({ messageId: '<b>' });
    expect(calls[0].url.searchParams.get('email')).toBe('ada@example.org');
    expect(await brevo.findSentEmail({ ...message, key: 'none' })).toBeNull();
    answer = () => Response.json({ count: 0 });
    expect(await brevo.findSentEmail(message)).toBeNull();
  });
});
