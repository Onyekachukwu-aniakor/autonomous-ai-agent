import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.js'],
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
      // Empty, so tests never send real email even once .env has a real account.
      BREVO_API_KEY: '',
      BREVO_SENDER_EMAIL: '',
      BREVO_SENDER_NAME: '',
      BREVO_REPLY_DOMAIN: '',
      BREVO_WEBHOOK_SECRET: '',
      EMAIL_TEST_TO: '',
      ZENDESK_SUBDOMAIN: '',
      ZENDESK_CLIENT_ID: '',
      ZENDESK_CLIENT_SECRET: '',
    },
  },
});
