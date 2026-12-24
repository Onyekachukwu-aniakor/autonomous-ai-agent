import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.js'],
    // Takes priority over .env, so tests can never reach the real database.
    env: { MONGODB_URI: 'mongodb://127.0.0.1:1/test' },
  },
});
