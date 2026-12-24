import { z } from 'zod';
import { email } from './common.js';

const text = (max) => z.string().trim().min(1).max(max);
const pence = z.number().int().min(0).max(100_000_000);

const timeZone = z.string().refine((value) => {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, 'Use a time zone such as Europe/London');

export const newOrderBody = z.strictObject({
  customer: z.strictObject({
    firstName: text(100),
    lastName: text(100),
    email,
    language: z.string().regex(/^[a-z]{2}$/, 'Use a two-letter code such as en').default('en'),
    timeZone: timeZone.default('Europe/London'),
    acceptsUpdates: z.boolean().default(true),
  }),
  order: z.strictObject({
    orderNumber: text(50),
    items: z
      .array(z.strictObject({ name: text(200), quantity: z.number().int().min(1), unitPricePence: pence }))
      .min(1)
      .max(200),
    totalPence: pence, // sent separately, because of discounts and postage
    placedAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  }),
  parcel: z.strictObject({
    trackingNumber: text(100),
    promisedDate: z.iso.date('Use a real date such as 2027-01-31'),
  }),
});
