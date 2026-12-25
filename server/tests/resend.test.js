import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Answers the way Resend's documentation describes. No real account is used.
let calls, answer, resend;
async function load(settings = {}) {
  const values = { RESEND_API_KEY: 'very-secret-key', RESEND_SENDER_EMAIL: 'hello@Shop.test', RESEND_REPLY_DOMAIN: 'ABC.resend.app', RESEND_WEBHOOK_SECRET: `whsec_${'x'.repeat(32)}`, ...settings };
  for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
  vi.resetModules();
  resend = await import('../controllers/integrations/email/resend.js');
}
beforeEach(async () => {
  calls = [];
  answer = () => Response.json({ id: 'id-1' });
  vi.stubGlobal('fetch', async (url, { method, headers, body }) => {
    calls.push({ method, url: new URL(url), headers, body: body && JSON.parse(body) });
    return answer(new URL(url).pathname);
  });
  await load();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const message = { to: { email: 'ada@example.org', name: 'Ada Obi' }, replyTo: 'ticket-1@shop.test', subject: 'S', text: 'Hi', key: 'key-1' };
const refuse = (status, name) => () => Response.json({ statusCode: status, name, message: 'ada@example.org is bad' }, { status });

describe('Resend', () => {
  it('is sent one email, marked so that it can be recognised', async () => {
    expect(await resend.sendEmail(message)).toEqual({ messageId: 'id-1' });
    expect(calls).toHaveLength(1);
    expect(calls[0].url.href).toBe('https://api.resend.com/emails');
    expect(calls[0].headers).toMatchObject({ authorization: 'Bearer very-secret-key', 'idempotency-key': 'key-1' });
    expect(calls[0].body).toEqual({
      from: 'Delivery updates <hello@Shop.test>',
      to: ['ada@example.org'],
      reply_to: message.replyTo,
      subject: 'S',
      text: 'Hi',
      tags: [{ name: 'key', value: 'key-1' }],
    });
  });

  it('takes replies on their own domain', () => {
    expect(resend.replyDomain).toBe('abc.resend.app');
  });

  it('gets only our own address while testing', async () => {
    await load({ EMAIL_TEST_TO: 'me@shop.test' });
    expect(resend.mode).toBe('test_address');
    await resend.sendEmail(message);
    expect(JSON.stringify(calls[0].body)).not.toContain('ada@example.org');
    expect(calls[0].body.to).toEqual(['me@shop.test']);
  });

  it('separates a refusal from not knowing, and keeps the customer out of the error', async () => {
    const failure = () => resend.sendEmail(message).catch((e) => e);
    answer = refuse(403, 'validation_error');
    expect(await failure()).toMatchObject({ refused: true, message: 'Resend answered 403 (validation_error) to POST /emails' });
    answer = refuse(409, 'invalid_idempotent_request');
    expect(await failure()).toMatchObject({ refused: false, code: 'invalid_idempotent_request' });
    answer = () => new Response('<html>', { status: 502 });
    expect((await failure()).refused).toBe(false);
  });

  it('is asked whether an email was sent, opening only the likely ones', async () => {
    const list = [
      { id: 'other-key', to: ['ada@example.org'], created_at: '2026-04-03 22:13:43.1+00' },
      { id: 'other-person', to: ['bo@example.org'], created_at: '2026-04-03 22:13:43.1+00' },
      { id: 'ours', to: ['Ada@example.org'], created_at: '2026-04-03 22:13:42.674981+00' },
      { id: 'too-old', to: ['ada@example.org'], created_at: '2026-04-03 21:00:00.1+00' },
    ];
    answer = (path) => {
      if (path === '/emails') return Response.json({ object: 'list', data: list });
      return Response.json({ id: path.slice(8), tags: [{ name: 'key', value: path === '/emails/ours' ? 'key-1' : 'x' }] });
    };
    const asked = { ...message, triedAt: new Date('2026-04-03T22:13:42Z') };
    expect(await resend.findSentEmail(asked)).toEqual({ messageId: 'ours' });
    expect(calls.map((c) => c.url.pathname)).toEqual(['/emails', '/emails/other-key', '/emails/ours']);
    expect(await resend.findSentEmail({ ...asked, key: 'none' })).toBeNull();
  });
});
