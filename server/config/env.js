import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({
  path: fileURLToPath(new URL('../.env', import.meta.url)),
  quiet: true,
});

const envSchema = z.object({
  MONGODB_URI: z
    .string({ error: 'is missing' })
    .regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),
  PORT: z.coerce.number().int().positive().default(5050),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  // Report names and reasons only, never the values.
  const problems = result.error.issues.map((i) => `${i.path.join('.')} ${i.message}`);
  throw new Error(`Invalid environment settings in server/.env: ${problems.join('; ')}`);
}

export const env = result.data;
