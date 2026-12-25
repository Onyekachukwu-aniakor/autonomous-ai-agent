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

// An empty line in .env counts as not set.
const optional = z.preprocess((value) => value || undefined, z.string().optional());
const optionalEmail = z.preprocess((value) => value || undefined, z.email('must be an email address').optional());
const ZENDESK = ['ZENDESK_SUBDOMAIN', 'ZENDESK_CLIENT_ID', 'ZENDESK_CLIENT_SECRET'];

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
  // Parcels are only pretend until this is set.
  TRACK17_API_KEY: optional,
  // Customer emails are only pretend until there is an address to send from.
  RESEND_API_KEY: optional,
  RESEND_WEBHOOK_SECRET: z.preprocess((value) => value || undefined, z.string().regex(/^whsec_.{16,}$/, 'must start with whsec_').optional()),
  RESEND_SENDER_EMAIL: optionalEmail,
  // Not taken from the sender, whose domain may already have real inboxes.
  RESEND_REPLY_DOMAIN: z.preprocess(
    (value) => value || undefined,
    z.string().toLowerCase().regex(/^([a-z0-9-]+\.)+[a-z]{2,}$/, 'must be a domain, such as reply.example.com').optional(),
  ),
  RESEND_SENDER_NAME: z.preprocess(
    (value) => value || undefined,
    z.string().max(70).regex(/^[^<>"@,]*$/, 'must not contain < > " @ or a comma').default('Delivery updates'),
  ),
  // While testing: every email goes here instead of to the customer.
  EMAIL_TEST_TO: optionalEmail,
  // Only to keep tickets in Zendesk instead of our own desk.
  ZENDESK_SUBDOMAIN: z.preprocess(
    (value) => value || undefined,
    z.string().regex(/^[a-z0-9][a-z0-9-]*$/i, 'must be only the part before .zendesk.com').optional(),
  ),
  ZENDESK_CLIENT_ID: optional,
  ZENDESK_CLIENT_SECRET: optional,
}).superRefine((values, ctx) => {
  const missing = [
    ...(values.RESEND_SENDER_EMAIL ? ['RESEND_API_KEY', 'RESEND_WEBHOOK_SECRET', 'RESEND_REPLY_DOMAIN'] : []),
    ...(ZENDESK.some((key) => values[key]) ? ZENDESK : []), // all or none
  ].filter((key) => !values[key]);
  for (const key of missing) ctx.addIssue({ code: 'custom', path: [key], message: 'is missing' });
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  // Report names and reasons only, never the values.
  const problems = result.error.issues.map((i) => `${i.path.join('.')} ${i.message}`);
  throw new Error(`Invalid environment settings in server/.env: ${problems.join('; ')}`);
}

export const env = result.data;
