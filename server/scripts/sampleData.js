const HOUR = 60 * 60 * 1000;

const customers = [
  { firstName: 'Amelia', lastName: 'Hughes' },
  { firstName: 'Tunde', lastName: 'Bakare' },
  { firstName: 'Priya', lastName: 'Shah' },
  { firstName: 'Callum', lastName: 'Reid' },
  { firstName: 'Sofia', lastName: 'Marino' },
  { firstName: 'Claire', lastName: 'Dubois', language: 'fr', timeZone: 'Europe/Paris' },
  { firstName: 'Owen', lastName: 'Price', acceptsUpdates: false },
].map((c) => ({
  language: 'en',
  timeZone: 'Europe/London',
  acceptsUpdates: true,
  ...c,
  // example.com is reserved for examples, so these can never reach a real person.
  email: `${c.firstName}.${c.lastName}@example.com`.toLowerCase(),
}));

// promised and eta are days from today. expected is what the delay rules in
// business-rules.md should decide; null means "not delayed".
const scenarios = [
  { note: 'On time', customer: 0, item: 'Desk lamp', price: 3200, status: 'in_transit', promised: 2, eta: 2, scan: 5, event: 'Departed sorting centre', location: 'Leeds', expected: null },
  { note: 'Arriving early', customer: 1, item: 'Phone case', price: 1500, status: 'out_for_delivery', promised: 1, eta: 0, scan: 2, event: 'Out for delivery', location: 'London', expected: null },
  { note: 'Delivered on time', customer: 2, item: 'Backpack', price: 6000, status: 'delivered', promised: -1, eta: -1, scan: 26, event: 'Delivered', location: 'Bristol', expected: null },
  { note: 'Cancelled', customer: 3, item: 'Board game', price: 2400, status: 'cancelled', promised: -2, eta: null, scan: 90, event: 'Shipment cancelled by sender', location: 'Leeds', expected: null },
  { note: 'Not shipped yet', customer: 4, item: 'Yoga mat', price: 2100, status: 'pending', promised: 3, eta: null, scan: null, expected: null },
  { note: 'Late, customs, under £50', customer: 4, item: 'Ceramic bowl', price: 4500, status: 'exception', promised: 0, eta: 4, scan: 8, event: 'Held by customs awaiting clearance', location: 'Heathrow', expected: 'late_eta' },
  { note: 'Late, high value', customer: 0, item: 'Headphones', price: 18000, status: 'in_transit', promised: 0, eta: 2, scan: 6, event: 'Delayed: high parcel volumes at depot', location: 'Manchester', expected: 'late_eta' },
  { note: 'Late, exactly £50', customer: 1, item: 'Coffee grinder', price: 5000, status: 'exception', promised: 0, eta: 1, scan: 4, event: 'Delivery attempted, nobody home', location: 'London', expected: 'late_eta' },
  { note: 'Late, address problem', customer: 3, item: 'Notebook set', price: 1900, status: 'exception', promised: -1, eta: 2, scan: 10, event: 'Address incomplete, flat number missing', location: 'Glasgow', expected: 'late_eta' },
  { note: 'Late, damaged', customer: 2, item: 'Glass vase', price: 4200, status: 'exception', promised: 0, eta: 5, scan: 12, event: 'Parcel damaged in transit', location: 'Coventry', expected: 'late_eta' },
  { note: 'Late, customer opted out', customer: 6, item: 'Running socks', price: 1400, status: 'in_transit', promised: 0, eta: 3, scan: 7, event: 'Delayed: high parcel volumes at depot', location: 'Cardiff', expected: 'late_eta' },
  { note: 'Late, French speaker', customer: 5, item: 'Tea selection', price: 2800, status: 'exception', promised: -1, eta: 3, scan: 9, event: 'Held by customs awaiting clearance', location: 'Calais', expected: 'late_eta' },
  { note: 'Silent for 72 hours', customer: 1, item: 'Paperback bundle', price: 2400, status: 'in_transit', promised: 2, eta: 2, scan: 72, event: 'Arrived at depot', location: 'Derby', expected: 'silent_parcel' },
  { note: 'Promised date passed, no ETA', customer: 2, item: 'Plant pot', price: 2200, status: 'in_transit', promised: -2, eta: null, scan: 20, event: 'In transit', location: 'Norwich', expected: 'promise_passed' },
  // Five parcels, same place and cause: enough for one shared incident.
  ...['Wool scarf', 'Desk mat', 'Water bottle', 'Umbrella', 'Photo frame'].map((item, i) => ({
    note: 'Birmingham snow', customer: i, item, price: 1800 + i * 300, status: 'exception', promised: 0, eta: 3, scan: 3 + i, event: 'Delayed: heavy snow, depot closed', location: 'Birmingham', expected: 'late_eta',
  })),
];

function dayFromToday(now, days) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(now);
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function buildSampleData(now = new Date()) {
  const hoursAgo = (hours) => new Date(now.getTime() - hours * HOUR);

  const parcels = scenarios.map((s, i) => {
    const number = 1001 + i;
    const trackingNumber = `FAKE${number}GB`;
    const events =
      s.scan === null
        ? []
        : [
            { eventId: `${trackingNumber}-1`, status: 'in_transit', description: 'Collected from sender', location: 'Leeds', occurredAt: hoursAgo(s.scan + 24) },
            { eventId: `${trackingNumber}-2`, status: s.status, description: s.event, location: s.location, occurredAt: hoursAgo(s.scan) },
          ];

    return {
      note: s.note,
      expected: s.expected,
      customerEmail: customers[s.customer].email,
      order: {
        orderNumber: `DEMO-${number}`,
        items: [{ name: s.item, quantity: 1, unitPricePence: s.price }],
        totalPence: s.price,
        currency: 'GBP',
        placedAt: hoursAgo((s.scan ?? 0) + 48),
      },
      tracking: {
        trackingNumber,
        status: s.status,
        etaDate: s.eta === null ? null : dayFromToday(now, s.eta),
        events,
      },
      promisedDate: dayFromToday(now, s.promised),
    };
  });

  return { customers, parcels };
}
