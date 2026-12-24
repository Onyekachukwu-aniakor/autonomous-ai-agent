import { name as carrierName, FakeCarrierParcel } from '../controllers/integrations/carrier/fakeCarrier.js';
import Customer from '../models/Customer.js';
import Order from '../models/Order.js';
import Settings from '../models/Settings.js';
import Shipment from '../models/Shipment.js';
import { buildSampleData } from './sampleData.js';

const save = (Model, key, values) =>
  Model.findOneAndUpdate(key, { $set: values }, {
    upsert: true,
    returnDocument: 'after',
    runValidators: true,
    setDefaultsOnInsert: true,
  });

// Only touches the sample records, matched by email, order and tracking number.
// Running it again refreshes them instead of adding more.
export async function seedDatabase(now = new Date()) {
  const { customers, parcels } = buildSampleData(now);
  await Settings.load();

  const customerIds = new Map();
  for (const { email, ...values } of customers) {
    customerIds.set(email, (await save(Customer, { email }, values))._id);
  }

  await Promise.all(
    parcels.map(async ({ customerEmail, order, tracking, promisedDate }) => {
      const { orderNumber, ...orderValues } = order;
      const { trackingNumber, ...trackingValues } = tracking;
      const latest = tracking.events.at(-1);

      const savedOrder = await save(Order, { orderNumber }, {
        ...orderValues,
        customer: customerIds.get(customerEmail),
      });
      await save(FakeCarrierParcel, { trackingNumber }, trackingValues);
      await save(Shipment, { carrier: carrierName, trackingNumber }, {
        ...trackingValues,
        order: savedOrder._id,
        promisedDate,
        etaVersion: tracking.etaDate ? 1 : 0,
        lastScanAt: latest?.occurredAt ?? null,
        lastLocation: latest?.location ?? null,
      });
    }),
  );

  return {
    customers: customers.length,
    shipments: parcels.length,
    late: parcels.filter((p) => p.expected).length,
  };
}
