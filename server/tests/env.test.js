import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('environment settings', () => {
  it('rejects a bad MONGODB_URI without printing its value', async () => {
    vi.resetModules();
    vi.stubEnv('MONGODB_URI', 'my-secret-value');

    const error = await import('../config/env.js').catch((e) => e);

    expect(error.message).toContain('MONGODB_URI');
    expect(error.message).not.toContain('my-secret-value');
  });
});
