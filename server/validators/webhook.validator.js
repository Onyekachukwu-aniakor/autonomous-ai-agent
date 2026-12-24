import { z } from 'zod';

// Loose, because carriers add fields over time and that must not break us.
export const carrierEventBody = z.looseObject({
  eventId: z.string().min(1).max(200),
  trackingNumber: z.string().min(1).max(100),
});
