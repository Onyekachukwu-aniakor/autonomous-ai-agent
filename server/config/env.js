import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({
  path: fileURLToPath(new URL('../.env', import.meta.url)),
  quiet: true,
});

// Zendesk publishes this secret for testing webhooks, so anyone could sign with it.
const ZENDESK_PUBLIC_TEST_SECRET = 'dGhpc19zZWNyZXRfaXNfZm9yX3Rlc3Rpbmdfb25seQ==';

const secret = (minLength) =>
  z.string({ error: 'is missing' }).min(minLength, `must be at least ${minLength} characters`);

const envSchema = z.object({
  NODE_ENV: z.string().default('development'),
  MONGODB_URI: z
    .string({ error: 'is missing' })
    .regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),
  PORT: z.coerce.number().int().positive().default(5050),
  // The address QStash calls. Its signature covers the full URL.
  SERVER_URL: z.url({ error: 'must be a full URL' }).default('http://localhost:5050'),
  JWT_SECRET: secret(32),
  CARRIER_WEBHOOK_SECRET: secret(16),
  ZENDESK_WEBHOOK_SECRET: secret(16).refine((value) => value !== ZENDESK_PUBLIC_TEST_SECRET, {
    error: "must not be Zendesk's public test secret",
  }),
  QSTASH_URL: z.url({ error: 'must be a full URL' }).default('https://qstash.upstash.io'),
  QSTASH_TOKEN: secret(16),
  QSTASH_CURRENT_SIGNING_KEY: secret(16),
  QSTASH_NEXT_SIGNING_KEY: secret(16),
  ANTHROPIC_API_KEY: secret(16),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  // Report names and reasons only, never the values.
  const problems = result.error.issues.map((i) => `${i.path.join('.')} ${i.message}`);
  throw new Error(`Invalid environment settings in server/.env: ${problems.join('; ')}`);
}

export const env = result.data;
