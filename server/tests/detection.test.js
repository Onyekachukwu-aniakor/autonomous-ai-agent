import { createHash, createHmac } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../config/env.js';
import { FakeCarrierParcel } from '../controllers/integrations/carrier/fakeCarrier.js';
import { carrier } from '../controllers/integrations/carrier/index.js';
import { publishJob } from '../controllers/integrations/qstash/index.js';
import { checkShipment } from '../controllers/services/delay.service.js';
import Customer from '../models/Customer.js';
import DelayCase from '../models/DelayCase.js';
import Incident from '../models/Incident.js';
import Order from '../models/Order.js';
import Shipment from '../models/Shipment.js';
import WebhookEvent from '../models/WebhookEvent.js';
import { buildSampleData } from '../scripts/sampleData.js';
import { seedDatabase } from '../scripts/seedDatabase.js';
import app from '../server.js';
import { useDatabase } from './helpers/useDatabase.js';

vi.mock('../controllers/integrations/qstash/index.js', () => ({ publishJob: vi.fn() }));

useDatabase();

const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

function sendWebhook(payload) {
  const body = JSON.stringify(payload);
  const signature = createHmac('sha256', env.CARRIER_WEBHOOK_SECRET).update(body).digest('hex');
  return request(app)
    .post('/api/webhooks/carrier')
    .set({ 'Content-Type': 'application/json', 'x-carrier-signature': signature })
    .send(body);
}

function runJob(payload = {}, headers = {}) {
  const body = JSON.stringify(payload);
  const signature = jwt.sign(
    { body: createHash('sha256').update(body).digest('base64url') },
    env.QSTASH_CURRENT_SIGNING_KEY,
    { issuer: 'Upstash', subject: `${env.SERVER_URL}/api/jobs/check-shipments`, expiresIn: 300 },
  );
  return request(app)
    .post('/api/jobs/check-shipments')
    .set({ 'upstash-signature': signature, ...headers })
    .send(body);
}

let order;
async function addParcel(trackingNumber = 'T1', values = {}) {
  const tracking = { status: 'in_transit', etaDate: day(3), events: [], ...values };
  await FakeCarrierParcel.create({ trackingNumber, ...tracking });
  return Shipment.create({ order, carrier: carrier.name, trackingNumber, promisedDate: day(3), etaDate: day(3), etaVersion: 1 });
}
const scan = (values, trackingNumber = 'T1') =>
  carrier.addScan(trackingNumber, { status: 'in_transit', description: 'In transit', location: 'Leeds', ...values });
const SNOW = { status: 'exception', description: 'Heavy snow', location: 'Hull', etaDate: day(6) };
const openCase = () => DelayCase.findOne({ status: 'open' });

beforeEach(async () => {
  vi.clearAllMocks();
  const customer = await Customer.create({ firstName: 'Ada', lastName: 'Obi', email: 'ada@example.org' });
  order = await Order.create({ orderNumber: 'O1', customer, totalPence: 1000, placedAt: new Date() });
});

describe('scheduled check', () => {
  it('opens one case per late sample parcel and one Birmingham incident, however often it runs', async () => {
    await seedDatabase();

    expect((await runJob()).body).toMatchObject({ opened: 14, failed: 0, more: false });
    expect((await runJob()).body).toMatchObject({ opened: 0, updated: 0, closed: 0, failed: 0 });

    const cases = await DelayCase.find().populate('shipment');
    const expected = buildSampleData().parcels.filter((p) => p.expected);
    expect(Object.fromEntries(cases.map((c) => [c.shipment.trackingNumber, c.delayReason]))).toEqual(
      Object.fromEntries(expected.map((p) => [p.tracking.trackingNumber, p.expected])),
    );

    const incidents = await Incident.find();
    expect(incidents).toHaveLength(1);
    expect(incidents[0]).toMatchObject({ location: 'Birmingham', cause: 'weather', status: 'open' });
    expect(cases.filter((c) => c.incident?.equals(incidents[0]._id))).toHaveLength(5);
  });

  it('opens no extra cases when two checks run at once', async () => {
    await seedDatabase();
    const results = await Promise.all([runJob(), runJob(), runJob()]);

    expect(results.every((r) => r.status === 200 && r.body.failed === 0)).toBe(true);
    expect(await DelayCase.countDocuments()).toBe(14);
    expect(await Incident.countDocuments()).toBe(1);
  });

  it('continues in pages, and a retry asks for the same next page', async () => {
    await Promise.all(Array.from({ length: 60 }, (_, i) => addParcel(`P${i}`)));

    const first = await runJob({}, { 'upstash-message-id': 'msg_1' });
    await runJob({}, { 'upstash-message-id': 'msg_1' });
    expect(first.body).toMatchObject({ checked: 50, more: true });

    const [[name, body, options], repeat] = publishJob.mock.calls;
    expect(name).toBe('check-shipments');
    expect(options.deduplicationId).toMatch(/^[\w-]+$/);
    expect(repeat).toEqual([name, body, options]);
    expect((await runJob(body)).body).toMatchObject({ checked: 10, more: false });
  });

  it('keeps going when one parcel fails, and reports an outage when all do', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await addParcel('T1');
    await addParcel('T2');
    await FakeCarrierParcel.updateOne({ trackingNumber: 'T1' }, { status: 'nonsense' });

    expect((await runJob()).body).toMatchObject({ checked: 2, failed: 1, unchanged: 1 });
    await FakeCarrierParcel.updateOne({ trackingNumber: 'T2' }, { status: 'nonsense' });
    expect((await runJob()).status).toBe(503);
  });
});

describe('carrier webhook', () => {
  it('opens a case, and ignores the same event sent again', async () => {
    await addParcel();
    const event = await scan(SNOW);

    const results = await Promise.all([1, 2, 3].map(() => sendWebhook(event)));
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect((await sendWebhook(event)).body.result).toBe('duplicate');

    expect(await DelayCase.countDocuments()).toBe(1);
    expect(await WebhookEvent.countDocuments()).toBe(1);
    expect((await Shipment.findOne()).etaVersion).toBe(2); // one change, counted once
    expect(await openCase()).toMatchObject({ delayReason: 'late_eta', cause: 'weather', causeLocation: 'Hull', etaVersion: 2 });
  });

  it('records but skips unknown parcels, and rejects unusable events', async () => {
    expect((await sendWebhook({ eventId: 'e1', trackingNumber: 'nope' })).body.result).toBe('ignored');
    expect((await sendWebhook({ trackingNumber: 'T1' })).status).toBe(400);
  });

  it('finishes an event that failed the first time', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await addParcel();
    const event = await scan(SNOW);
    await FakeCarrierParcel.updateOne({}, { status: 'nonsense' });

    expect((await sendWebhook(event)).status).toBe(500);
    expect((await WebhookEvent.findOne()).status).toBe('failed');

    await FakeCarrierParcel.updateOne({}, { status: 'exception' });
    expect((await sendWebhook(event)).body.result).toBe('processed');
    expect(await DelayCase.countDocuments()).toBe(1);
  });

  it('is not confused by an old event arriving late', async () => {
    await addParcel();
    const late = await scan(SNOW);
    const delivered = await scan({ status: 'delivered', description: 'Delivered' });

    await sendWebhook(delivered);
    await sendWebhook(late);

    expect((await Shipment.findOne()).status).toBe('delivered');
    expect(await DelayCase.countDocuments()).toBe(0);
  });
});

describe('a case over time', () => {
  let parcel;
  const check = () => checkShipment(parcel._id);
  beforeEach(async () => {
    parcel = await addParcel();
    await scan(SNOW);
    expect(await check()).toBe('opened');
  });

  it('updates the same case when the ETA slips again', async () => {
    await scan({ etaDate: day(8) });

    expect(await check()).toBe('updated');
    expect(await DelayCase.countDocuments()).toBe(1);
    expect((await openCase()).etaVersion).toBe(3);
  });

  it.each([
    ['delivered', { status: 'delivered' }, 'delivered_before_contact'],
    ['cancelled', { status: 'cancelled' }, 'cancelled'],
    ['returned', { status: 'returned' }, 'returned'],
    ['back on time', { etaDate: day(2) }, 'back_on_track'],
  ])('closes when %s', async (name, change, closedReason) => {
    await scan(change);

    expect(await check()).toBe('closed');
    expect(await DelayCase.findOne()).toMatchObject({ status: 'closed', closedReason });
  });

  it('opens a new case if it slips after being back on time', async () => {
    await scan({ etaDate: day(2) });
    await check();
    await scan({ etaDate: day(7) });

    expect(await check()).toBe('opened');
    expect(await DelayCase.countDocuments()).toBe(2);
  });

  it('stays open while a customer who was told still needs a final message', async () => {
    await DelayCase.updateOne({}, { firstNotifiedAt: new Date(), stage: 'notified' });
    await scan({ status: 'delivered' });
    expect(await check()).toBe('unchanged');

    await DelayCase.updateOne({}, { stage: 'with_staff' }); // staff do the talking now
    expect(await check()).toBe('closed');
    expect((await DelayCase.findOne()).closedReason).toBe('delivered');
  });

  it('respects staff solving a case until the ETA changes again', async () => {
    await DelayCase.updateOne({}, { status: 'closed', closedReason: 'solved_by_staff' });
    expect(await check()).toBe('unchanged');

    await scan({ etaDate: day(9) });
    expect(await check()).toBe('opened');
  });

  it('does not overwrite a cause after investigation starts', async () => {
    await DelayCase.updateOne({}, { stage: 'with_staff', cause: 'lost_or_damaged' });
    await scan({ description: 'Held by customs', etaDate: day(8) });
    await check();

    expect((await openCase()).cause).toBe('lost_or_damaged');
  });
});

describe('shared incidents', () => {
  const makeLate = async (count, change) => {
    const parcels = await Promise.all(Array.from({ length: count }, (_, i) => addParcel(`S${i}`)));
    await Promise.all(parcels.map((p) => scan(change, p.trackingNumber)));
    await Promise.all(parcels.map((p) => checkShipment(p._id)));
    return parcels;
  };

  it('needs five parcels, then accepts more, and closes with its last case', async () => {
    const parcels = await makeLate(4, SNOW);
    expect(await Incident.countDocuments()).toBe(0);

    for (const name of ['X1', 'X2']) {
      const extra = await addParcel(name);
      await scan(SNOW, name);
      await checkShipment(extra._id);
      parcels.push(extra);
    }
    const [incident] = await Incident.find();
    expect(await DelayCase.countDocuments({ incident: incident._id })).toBe(6);

    for (const p of parcels) {
      expect((await Incident.findOne()).status).toBe('open');
      await scan({ status: 'delivered' }, p.trackingNumber);
      await checkShipment(p._id);
    }
    expect((await Incident.findOne()).status).toBe('closed');
  });

  it('forms one incident when five parcels arrive at once', async () => {
    await makeLate(5, SNOW);

    expect(await Incident.countDocuments()).toBe(1);
    expect(await DelayCase.countDocuments({ incident: null })).toBe(0);
  });

  it('does not group problems that belong to one parcel', async () => {
    await makeLate(5, { status: 'exception', description: 'Address incomplete', location: 'Hull', etaDate: day(6) });

    expect(await DelayCase.countDocuments({ cause: 'address_problem' })).toBe(5);
    expect(await Incident.countDocuments()).toBe(0);
  });

  it('ignores cases older than the time window', async () => {
    await makeLate(4, SNOW);
    await DelayCase.updateMany({}, { createdAt: new Date(Date.now() - 25 * 3_600_000) }, { timestamps: false, overwriteImmutable: true });
    const extra = await addParcel('X1');
    await scan(SNOW, 'X1');
    await checkShipment(extra._id);

    expect(await Incident.countDocuments()).toBe(0);
  });
});
