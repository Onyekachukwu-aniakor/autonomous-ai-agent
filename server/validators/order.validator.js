import { z } from 'zod';
import { COURIERS } from '../controllers/integrations/carrier/couriers.js';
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
    trackingNumber: text(100).toUpperCase(),
    courier: z.enum(Object.keys(COURIERS)).optional(),
    promisedDate: z.iso.date('Use a real date such as 2027-01-31'),
  }),
});

const cell = z.string().trim().max(300, 'One of the boxes in the file has too much text').default('');

// As typed in a spreadsheet. orderUpload.service.js explains what is wrong with a row.
export const orderUploadBody = z.strictObject({
  save: z.boolean(),
  rows: z
    .array(
      z.strictObject({
        row: z.number().int().min(1), // where it is in the file
        orderNumber: cell,
        firstName: cell,
        lastName: cell,
        email: cell,
        language: cell,
        item: cell,
        amount: cell,
        courier: cell,
        trackingNumber: cell,
        promisedDate: cell,
        orderDate: cell,
      }),
    )
    .min(1, 'The file has no orders')
    .max(200, 'Upload at most 200 parcels at a time'),
});
