import { z } from 'zod';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address'));

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password').max(200),
});

export const newUserSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(100),
  email,
  password: z
    .string()
    .min(12, 'Use at least 12 characters')
    // bcrypt ignores everything after 72 bytes.
    .refine((value) => Buffer.byteLength(value) <= 72, 'Use a shorter password (72 bytes at most)'),
  role: z.enum(['admin', 'agent']),
});
