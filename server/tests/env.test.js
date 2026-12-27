import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('environment settings', () => {
  it('rejects an unsafe JWT_SECRET', async () => {
    vi.resetModules();
    vi.stubEnv('JWT_SECRET', 'too-short');

    await expect(import('../config/env.js')).rejects.toThrow('JWT_SECRET');
  });

  it('needs the other Resend settings before it sends real email', async () => {
    vi.resetModules();
    vi.stubEnv('RESEND_API_KEY', 'key'); // enough for connect-resend
    expect((await import('../config/env.js')).env.RESEND_API_KEY).toBe('key');
    vi.resetModules();
    vi.stubEnv('RESEND_SENDER_EMAIL', 'hello@shop.test');
    await expect(import('../config/env.js')).rejects.toThrow('RESEND_WEBHOOK_SECRET is missing; RESEND_REPLY_DOMAIN is missing');
  });

  it('rejects a bad MONGODB_URI without printing its value', async () => {
    vi.resetModules();
    vi.stubEnv('MONGODB_URI', 'my-secret-value');

    const error = await import('../config/env.js').catch((e) => e);

    expect(error.message).toContain('MONGODB_URI');
    expect(error.message).not.toContain('my-secret-value');
  });
});
