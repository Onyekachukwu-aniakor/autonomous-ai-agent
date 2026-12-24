import { z } from 'zod';
import { email } from './common.js';

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password').max(200),
});
