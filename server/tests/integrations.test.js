import { describe, expect, it } from 'vitest';
import { FakeCarrierParcel } from '../controllers/integrations/carrier/fakeCarrier.js';
import { carrier } from '../controllers/integrations/carrier/index.js';
import { zendesk } from '../controllers/integrations/zendesk/index.js';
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

describe('fake Zendesk', () => {
  const ticket = {
    externalId: 'case-1',
    requester: { name: 'Amelia', email: 'amelia@example.com' },
    subject: 'Delay',
    privateNote: 'Held at customs',
  };

  it('follows a ticket from private note to solved', async () => {
    const { id, status, comments } = await zendesk.createTicket(ticket);
    expect(status).toBe('new');
    expect(comments).toMatchObject([{ public: false, body: 'Held at customs' }]);

    await zendesk.addPrivateNote(id, 'Approved');
    expect((await zendesk.addPublicReply(id, 'Running late')).status).toBe('pending');
    expect((await zendesk.addCustomerReply(id, 'Thanks')).status).toBe('open');
    expect((await zendesk.solveTicket(id)).status).toBe('solved');

    const saved = await zendesk.findTicketByExternalId('case-1');
    expect(saved.id).toBe(id);
    expect(saved.comments.map((c) => [c.author, c.public])).toEqual([
      ['agent', false],
      ['agent', false],
      ['agent', true],
      ['customer', true],
    ]);
  });

  it('allows duplicates like the real one, so our own checks get tested', async () => {
    const first = await zendesk.createTicket(ticket);
    const second = await zendesk.createTicket(ticket);

    expect(first.id).not.toBe(second.id);
  });
});
