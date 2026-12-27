import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.js'],
    testTimeout: 20_000, // a few use hundreds of records, which is slow on a busy computer
    globalSetup: ['tests/helpers/mongo.js'],
    // Takes priority over .env, so tests can never reach the real database.
    // Database tests use the temporary server started in tests/helpers/mongo.js.
    env: {
      MONGODB_URI: 'mongodb://127.0.0.1:1/test',
      SERVER_URL: 'https://server.test',
      JWT_SECRET: 'test-jwt-secret-that-is-long-enough',
      CARRIER_WEBHOOK_SECRET: 'test-carrier-secret',
      ZENDESK_WEBHOOK_SECRET: 'test-zendesk-secret',
      QSTASH_URL: 'https://qstash.test',
      QSTASH_TOKEN: 'test-qstash-token',
      QSTASH_CURRENT_SIGNING_KEY: 'test-qstash-current-key',
      QSTASH_NEXT_SIGNING_KEY: 'test-qstash-next-key',
      ANTHROPIC_API_KEY: 'test-anthropic-key',
      TRACK17_API_KEY: '',
      // Empty, so tests never send real email even once .env has a real account.
      RESEND_API_KEY: '',
      RESEND_WEBHOOK_SECRET: '',
      RESEND_SENDER_EMAIL: '',
      RESEND_REPLY_DOMAIN: '',
      RESEND_SENDER_NAME: '',
      EMAIL_TEST_TO: '',
      ZENDESK_SUBDOMAIN: '',
      ZENDESK_CLIENT_ID: '',
      ZENDESK_CLIENT_SECRET: '',
    },
  },
});
