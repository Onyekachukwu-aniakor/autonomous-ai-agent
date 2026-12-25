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

const mailbox = z.object({ Address: z.string().max(320), Name: z.string().nullish() });
const text = z.string().nullish();

// Brevo sends one or more emails at once, with more fields than we need.
export const incomingEmailsBody = z.object({
  items: z
    .array(
      z.object({
        Uuid: z.array(z.string()).nullish(),
        MessageId: text,
        From: mailbox,
        To: z.array(mailbox).nullish(),
        Cc: z.array(mailbox).nullish(),
        Recipients: z.array(z.string()).nullish(),
        Subject: text,
        ExtractedMarkdownMessage: text,
        RawTextBody: text,
        Attachments: z.array(z.object({ Name: text })).nullish(),
        Headers: z.record(z.string(), z.unknown()).nullish(),
        // Brevo's documents show it both ways.
        SpamScore: z.number().nullish(),
        Spam: z.object({ Score: z.number().nullish() }).nullish(),
      }),
    )
    .max(200),
});

export const deliveryEventBody = z.object({
  event: z.string().max(50),
  'message-id': z.string().max(500).optional(),
  tags: z.array(z.string()).nullish(),
});
