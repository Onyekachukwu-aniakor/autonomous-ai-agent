import { describe, expect, it } from 'vitest';
import { FakeCarrierParcel } from '../controllers/integrations/carrier/fakeCarrier.js';
import Customer from '../models/Customer.js';
import Order from '../models/Order.js';
import Shipment from '../models/Shipment.js';
import { buildSampleData } from '../scripts/sampleData.js';
import { seedDatabase } from '../scripts/seedDatabase.js';
import { useDatabase } from './helpers/useDatabase.js';

useDatabase();

const counts = () =>
  Promise.all([Customer, Order, Shipment, FakeCarrierParcel].map((m) => m.countDocuments()));

describe('sample data', () => {
  it('can be loaded twice without adding copies or touching other records', async () => {
    const real = await Customer.create({ firstName: 'Real', lastName: 'Person', email: 'real@example.org' });

    const first = await seedDatabase();
    const before = await counts();
    await seedDatabase();

    expect(first).toEqual({ customers: 7, shipments: 19, late: 14 });
    expect(await counts()).toEqual(before);
    expect(await Customer.findById(real._id)).toMatchObject({ firstName: 'Real' });
  });

  it('links each shipment to its order and customer', async () => {
    await seedDatabase();
    const shipment = await Shipment.findOne({ trackingNumber: 'FAKE1007GB' }).populate({
      path: 'order',
      populate: 'customer',
    });

    expect(shipment.order.orderNumber).toBe('DEMO-1007');
    expect(shipment.order.customer.email).toBe('amelia.hughes@example.com');
  });

  it('matches each expected result to the written delay rules', () => {
    const now = new Date('2027-01-10T12:00:00Z');

    for (const { note, expected, tracking, promisedDate } of buildSampleData(now).parcels) {
      const scan = tracking.events.at(-1)?.occurredAt;
      const active = !['delivered', 'cancelled', 'returned'].includes(tracking.status);

      let actual = null;
      if (active && tracking.etaDate > promisedDate) actual = 'late_eta';
      else if (active && !tracking.etaDate && promisedDate < '2027-01-10') actual = 'promise_passed';
      else if (active && scan && now - scan > 48 * 3600 * 1000) actual = 'silent_parcel';

      expect(actual, note).toBe(expected);
    }
  });

  it('includes five parcels that form one shared incident', () => {
    const snow = buildSampleData().parcels.filter((p) => p.note === 'Birmingham snow');

    expect(snow).toHaveLength(5);
    expect(new Set(snow.map((p) => p.tracking.events.at(-1).location))).toEqual(new Set(['Birmingham']));
  });
});
