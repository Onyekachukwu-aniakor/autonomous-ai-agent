import { z } from 'zod';
import { APPROVAL_STATUSES } from '../models/constants.js';
import { pageQuery } from './common.js';

export const approvalListQuery = z.strictObject({
  ...pageQuery,
  status: z.enum(APPROVAL_STATUSES).default('pending'),
});

export const decisionBody = z.discriminatedUnion('decision', [
  z.strictObject({
    decision: z.literal('approved'),
    editedText: z.string().trim().min(1, 'The message cannot be empty').max(5000).optional(),
  }),
  z.strictObject({ decision: z.literal('rejected') }),
]);
