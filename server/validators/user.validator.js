import { z } from 'zod';
import { email } from './common.js';

const name = z.string().trim().min(1, 'Enter a name').max(100);
const role = z.enum(['admin', 'agent']);
export const password = z
  .string()
  .min(12, 'Use at least 12 characters')
  // bcrypt ignores everything after 72 bytes.
  .refine((value) => Buffer.byteLength(value) <= 72, 'Use a shorter password (72 bytes at most)');

export const newUserSchema = z.strictObject({ name, email, password, role });

export const updateUserSchema = z
  .strictObject({ name, role, password, active: z.boolean() })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, 'Send at least one change');
