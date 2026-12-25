import { z } from 'zod';
import { TICKET_STATUSES } from '../models/constants.js';
import { pageQuery, search } from './common.js';

export const ticketListQuery = z.strictObject({ ...pageQuery, search, status: z.enum(TICKET_STATUSES).optional() });

// requestId is made by the page, so a double click or a retry is sent only once.
export const commentBody = z.strictObject({
  text: z.string().trim().min(1, 'The message cannot be empty').max(5000),
  requestId: z.uuid(),
});

export const statusBody = z.strictObject({ status: z.enum(['open', 'solved']) });
