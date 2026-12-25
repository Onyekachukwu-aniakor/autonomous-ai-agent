import { z } from 'zod';

// Only what tells us which ticket to look at. The rest is dropped, so customers'
// words are not stored twice.
export const zendeskEventBody = z.object({
  id: z.string().min(1).max(200),
  type: z.string().max(200),
  detail: z.object({ id: z.coerce.string().regex(/^\w{1,50}$/) }),
});

// Loose, because carriers add fields over time and that must not break us.
export const carrierEventBody = z.looseObject({
  eventId: z.string().min(1).max(200),
  trackingNumber: z.string().min(1).max(100),
});

// Only which parcel to look at. Its test button may send something else.
export const track17EventBody = z.object({
  event: z.string().max(100).optional(),
  data: z.object({ number: z.string().max(100).optional() }).nullish().catch(null),
});

const text = z.string().nullish();
const addresses = z.array(z.string()).nullish();

// Resend sends one event at a time. Which fields are there depends on the type.
export const emailEventBody = z.object({
  type: z.string().max(100),
  data: z.object({
    email_id: z.string().max(200).optional(),
    from: text,
    to: addresses,
    cc: addresses,
    bcc: addresses,
    received_for: addresses,
    subject: text,
    attachments: z.array(z.object({ filename: text })).nullish(),
    tags: z.object({ key: text }).nullish().catch(null),
    bounce: z.object({ type: text }).nullish(),
    failed: z.object({ reason: text }).nullish(),
  }),
});
