import { describe, expect, it } from 'vitest';
import { FakeCarrierParcel } from '../controllers/integrations/carrier/fakeCarrier.js';
import { carrier } from '../controllers/integrations/carrier/index.js';
import { useDatabase } from './helpers/useDatabase.js';

useDatabase();

describe('fake carrier', () => {
  it('returns tracking, and records a scan with a new ETA', async () => {
    await FakeCarrierParcel.create({ trackingNumber: 'T1', status: 'in_transit', etaDate: '2027-01-10' });

    const webhook = await carrier.addScan('T1', {
      status: 'exception',
      description: 'Delayed: heavy snow',
      location: 'Birmingham',
      etaDate: '2027-01-13',
    });
    const tracking = await carrier.getTracking('T1');

    expect(webhook).toMatchObject({ trackingNumber: 'T1', etaDate: '2027-01-13' });
    expect(tracking).toMatchObject({
      status: 'exception',
      etaDate: '2027-01-13',
      lastLocation: 'Birmingham',
      lastScanAt: webhook.occurredAt,
    });
    expect(tracking.events[0].eventId).toBe(webhook.eventId);
  });

  it('keeps the ETA when a scan does not include one', async () => {
    await FakeCarrierParcel.create({ trackingNumber: 'T1', status: 'in_transit', etaDate: '2027-01-10' });
    await carrier.addScan('T1', { status: 'in_transit', location: 'Leeds' });

    expect((await carrier.getTracking('T1')).etaDate).toBe('2027-01-10');
  });

  it('handles unknown parcels', async () => {
    expect(await carrier.getTracking('nope')).toBeNull();
    await expect(carrier.addScan('nope', { status: 'delivered' })).rejects.toThrow('Unknown');
  });
});
