import { z } from 'zod';
import { idParams } from './common.js';

export const checkShipmentsBody = z.strictObject({ after: idParams.shape.id.optional() });
export const updateTicketBody = z.strictObject({ caseId: idParams.shape.id });
export const investigateCaseBody = z.strictObject({ caseId: idParams.shape.id });
export const sendMessageBody = z.strictObject({ messageId: idParams.shape.id });

// QStash's report of a job that failed every try. It sends more than we need.
export const failedJobBody = z.object({
  url: z.url(),
  status: z.number().optional(),
  sourceBody: z.string().default(''), // base64
});
