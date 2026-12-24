import { z } from 'zod';
import { CASE_STATUSES } from '../models/constants.js';
import { pageQuery } from './common.js';

export const incidentListQuery = z.strictObject({
  ...pageQuery,
  status: z.enum(CASE_STATUSES).optional(),
});
