import { z } from 'zod';
import { pageQuery, search } from './common.js';

export const shipmentListQuery = z.strictObject({
  ...pageQuery,
  search,
  group: z.enum(['all', 'late', 'on_time', 'delivered']).default('all'),
});
