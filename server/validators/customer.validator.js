import { z } from 'zod';
import { email, pageQuery, search, timeZone } from './common.js';

const name = z.string().trim().min(1, 'Enter a name').max(100);

// Shared with new orders, which add defaults.
export const customerFields = {
  firstName: name,
  lastName: name,
  email,
  language: z.string().regex(/^[a-z]{2}$/, 'Use a two-letter code such as en'),
  timeZone,
  acceptsUpdates: z.boolean(),
};

export const customerListQuery = z.strictObject({ ...pageQuery, search });

export const customerChanges = z
  .strictObject(customerFields)
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, 'Send at least one change');
