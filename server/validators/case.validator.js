import { z } from 'zod';
import { CASE_STAGES, CASE_STATUSES, CAUSES } from '../models/constants.js';
import { pageQuery } from './common.js';

export const caseListQuery = z.strictObject({
  ...pageQuery,
  status: z.enum(CASE_STATUSES).optional(),
  stage: z.enum(CASE_STAGES).optional(),
  cause: z.enum(CAUSES).optional(),
});
