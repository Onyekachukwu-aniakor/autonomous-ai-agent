import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('environment settings', () => {
  it.each([
    ['JWT_SECRET', 'too-short'],
    ['ZENDESK_WEBHOOK_SECRET', 'dGhpc19zZWNyZXRfaXNfZm9yX3Rlc3Rpbmdfb25seQ=='],
  ])('rejects an unsafe %s', async (name, value) => {
    vi.resetModules();
    vi.stubEnv(name, value);

    await expect(import('../config/env.js')).rejects.toThrow(name);
  });

  it('needs all of the Brevo settings or none', async () => {
    vi.resetModules();
    vi.stubEnv('BREVO_API_KEY', 'key');
    await expect(import('../config/env.js')).rejects.toThrow('BREVO_WEBHOOK_SECRET is missing');
  });

  it('rejects a bad MONGODB_URI without printing its value', async () => {
    vi.resetModules();
    vi.stubEnv('MONGODB_URI', 'my-secret-value');

    const error = await import('../config/env.js').catch((e) => e);

    expect(error.message).toContain('MONGODB_URI');
    expect(error.message).not.toContain('my-secret-value');
  });
});
