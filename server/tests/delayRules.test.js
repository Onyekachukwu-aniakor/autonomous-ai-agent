import { describe, expect, it } from 'vitest';
import { findCause } from '../controllers/policies/causeRules.js';
import { findDelay } from '../controllers/policies/delayRules.js';
import { buildSampleData } from '../scripts/sampleData.js';

const now = new Date('2027-01-10T12:00:00Z');
const hoursAgo = (hours) => new Date(now - hours * 3_600_000);
const check = (shipment, options) =>
  findDelay(
    { status: 'in_transit', promisedDate: '2027-01-12', etaDate: '2027-01-12', lastScanAt: hoursAgo(1), ...shipment },
    { now, timeZone: 'Europe/London', silentParcelHours: 48, ...options },
  );

describe('delay rules', () => {
  it('agrees with every sample parcel', () => {
    for (const { note, expected, tracking, promisedDate } of buildSampleData(now).parcels) {
      const lastScanAt = tracking.events.at(-1)?.occurredAt;
      expect(check({ ...tracking, promisedDate, lastScanAt }), note).toBe(expected);
    }
  });

  it.each([
    ['ETA on the promised day', {}, null],
    ['ETA one day late', { etaDate: '2027-01-13' }, 'late_eta'],
    ['just under 48 hours without a scan', { lastScanAt: hoursAgo(47.9) }, null],
    ['48 hours without a scan', { lastScanAt: hoursAgo(48) }, 'silent_parcel'],
    ['not shipped yet', { status: 'pending', lastScanAt: null, etaDate: null }, null],
    ['promised day itself', { promisedDate: '2027-01-10', etaDate: null }, null],
    ['promised day passed', { promisedDate: '2027-01-09', etaDate: null }, 'promise_passed'],
    ['promised day and old ETA both passed', { promisedDate: '2027-01-09', etaDate: '2027-01-09' }, 'promise_passed'],
    ['returned, however late', { status: 'returned', etaDate: '2027-02-01' }, null],
  ])('%s', (name, shipment, expected) => {
    expect(check(shipment)).toBe(expected);
  });

  it('ends the promised day at midnight where the customer lives', () => {
    const late = { now: new Date('2027-01-10T23:30:00Z') }; // already the 11th in Paris
    const parcel = { promisedDate: '2027-01-10', etaDate: null };

    expect(check(parcel, late)).toBeNull();
    expect(check(parcel, { ...late, timeZone: 'Europe/Paris' })).toBe('promise_passed');
  });
});

describe('cause wording', () => {
  it.each([
    ['Delayed: heavy snow, depot closed', 'weather'],
    ['Delayed: high parcel volumes at depot', 'carrier_backlog'],
    ['Held by customs awaiting clearance', 'customs_hold'],
    ['Customs cleared', 'unknown'],
    ['Released by customs', 'unknown'],
    ['Delivery attempted, nobody home', 'failed_attempt'],
    ['Address incomplete, flat number missing', 'address_problem'],
    ['Parcel damaged in transit', 'lost_or_damaged'],
    ['Arrived at depot', 'unknown'],
  ])('%s', (description, cause) => {
    const found = findCause([{ eventId: 'e1', description, location: 'X', occurredAt: now }]);
    expect(found.cause).toBe(cause);
    expect(found.causeEventIds).toEqual(cause === 'unknown' ? [] : ['e1']);
  });

  it('uses the newest event that explains the delay', () => {
    const events = [
      { eventId: 'new', description: 'Heavy snow', location: 'B', occurredAt: hoursAgo(1) },
      { eventId: 'old', description: 'Held by customs', location: 'A', occurredAt: hoursAgo(9) },
    ];
    expect(findCause(events)).toEqual({ cause: 'weather', causeEventIds: ['new'], causeLocation: 'B' });
  });
});
