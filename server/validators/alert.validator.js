import { z } from 'zod';
import { pageQuery } from './common.js';

export const alertListQuery = z.strictObject({
  ...pageQuery,
  status: z.enum(['open', 'resolved']).default('open'),
});
