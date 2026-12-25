import { z } from 'zod';
import { customerFields } from './customer.validator.js';

const text = (max) => z.string().trim().min(1).max(max);
const pence = z.number().int().min(0).max(100_000_000);

export const newOrderBody = z.strictObject({
  customer: z.strictObject({
    ...customerFields,
    language: customerFields.language.default('en'),
    timeZone: customerFields.timeZone.default('Europe/London'),
    acceptsUpdates: customerFields.acceptsUpdates.default(true),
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
