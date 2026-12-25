import { z } from 'zod';

export const idParams = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'This is not a valid ID'),
});

// Query values arrive as text, so numbers are converted first.
export const pageQuery = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email('Enter a valid email address'));

export const search = z.string().trim().min(2, 'Search for at least 2 characters').max(100).optional();

export const timeZone = z.string().refine((value) => {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, 'Use a time zone such as Europe/London');
