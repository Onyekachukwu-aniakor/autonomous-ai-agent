import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.js'],
    globalSetup: ['tests/helpers/mongo.js'],
    // Takes priority over .env, so tests can never reach the real database.
    // Database tests use the temporary server started in tests/helpers/mongo.js.
    env: { MONGODB_URI: 'mongodb://127.0.0.1:1/test' },
  },
});
