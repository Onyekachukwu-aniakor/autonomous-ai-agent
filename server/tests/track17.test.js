import { createHash } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { carrier, carrierOf } from '../controllers/integrations/carrier/index.js';
import { getTracking, register, toTracking } from '../controllers/integrations/carrier/track17.js';
import { createSessionToken } from '../controllers/services/auth.service.js';
import { checkShipmentPage } from '../controllers/services/delay.service.js';
import { readDate, readPence } from '../controllers/services/orderUpload.service.js';
import { eraseCustomer } from '../controllers/services/privacy.service.js';
import Alert from '../models/Alert.js';
import Customer from '../models/Customer.js';
import DelayCase from '../models/DelayCase.js';
import Order from '../models/Order.js';
import Shipment from '../models/Shipment.js';
import User from '../models/User.js';
import WebhookEvent from '../models/WebhookEvent.js';
import app from '../server.js';
import { day } from './helpers/lateCase.js';
import { useDatabase } from './helpers/useDatabase.js';

// Before anything reads the settings.
const KEY = vi.hoisted(() => (process.env.TRACK17_API_KEY = 'very-secret-track-key'));
vi.mock('../controllers/integrations/qstash/index.js', () => ({ publishJob: vi.fn() }));

useDatabase();

// Answers the way 17TRACK's documentation describes. No real account is used.
let calls, followed, refuse, failWith;
beforeEach(() => {
  calls = [];
  followed = new Map(); // number to track_info
  refuse = {}; // number to error code, when registering
  failWith = [];
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url, { headers, body }) => {
    const path = new URL(url).pathname.replace('/track/v2.4/', '');
    const items = JSON.parse(body);
    calls.push({ path, headers, items });
    if (failWith.length) return failWith.shift();
    const accepted = [];
    const rejected = [];
    for (const item of items) {
      const no = (code) => rejected.push({ ...item, error: { code, message: `About ${item.number}` } });
      const known = followed.has(item.number);
      if (path === 'register') {
        if (refuse[item.number]) no(refuse[item.number]);
        else if (known) no(-18019901);
        else followed.set(item.number, { latest_status: { status: 'NotFound', sub_status: 'NotFound_Other' } }) && accepted.push(item);
      } else if (!known) no(-18019902);
      else {
        accepted.push({ ...item, track_info: followed.get(item.number) });
        if (path === 'deletetrack') followed.delete(item.number);
      }
    }
    return Response.json({ code: 0, data: { accepted, rejected } });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const scan = (hoursAgo, sub_status, description, location = 'Leeds') => ({ time_utc: new Date(Date.now() - hoursAgo * 3_600_000).toISOString(), sub_status, description, location });
const info = (status, events, { eta, source = 'Official', sub = `${status}_Other` } = {}) => ({
  latest_status: { status, sub_status: sub },
  time_metrics: { estimated_delivery_date: { source: eta ? source : null, from: null, to: eta ? `${eta}T18:00:00+00:00` : null } },
  tracking: { providers: [{ events }] },
});
const paths = () => calls.map(({ path }) => path);

describe('17TRACK', () => {
  it('is used for new parcels, while sample parcels keep the pretend carrier', () => {
    expect(carrier.name).toBe('17track');
    expect(carrierOf({ carrier: 'fake-carrier' }).name).toBe('fake-carrier');
    expect(() => carrierOf({ carrier: 'other' })).toThrow('Unknown carrier');
  });

  it('turns its answer into ours, oldest scan first', () => {
    const newest = scan(1, 'Exception_Delayed', 'Delayed by snow', 'Hull');
    const repeated = scan(9, 'InTransit_PickedUp', 'Collected');
    const tracking = toTracking('T1', info('Exception', [newest, repeated, { ...repeated }, scan(20, 'InfoReceived', 'Announced')], { eta: '2027-01-09' }));
    expect(tracking).toMatchObject({ status: 'exception', etaDate: '2027-01-09', lastLocation: 'Hull', lastScanAt: new Date(newest.time_utc) });
    expect(tracking.events.map(({ status, description }) => [status, description])).toEqual([['pending', 'Announced'], ['in_transit', 'Collected'], ['exception', 'Delayed by snow']]);
    expect(new Set(tracking.events.map(({ eventId }) => eventId)).size).toBe(3);
  });

  it.each([
    ['InfoReceived', 'InfoReceived', 'pending'],
    ['InTransit', 'InTransit_Departure', 'in_transit'],
    ['OutForDelivery', 'OutForDelivery_Other', 'out_for_delivery'],
    ['DeliveryFailure', 'DeliveryFailure_NoBody', 'exception'],
    ['Delivered', 'Delivered_Other', 'delivered'],
    ['Exception', 'Exception_Returned', 'returned'],
    ['Exception', 'Exception_Cancel', 'cancelled'],
    ['Exception', 'Exception_Lost', 'exception'],
  ])('reads %s (%s) as %s', (status, sub, ours) => {
    expect(toTracking('T1', info(status, [], { sub })).status).toBe(ours);
  });

  it('is not silent before the first real scan', () => {
    expect(toTracking('T1', info('InfoReceived', [scan(90, 'InfoReceived', 'Announced')])).lastScanAt).toBeNull();
  });

  it('knows nothing about a parcel the courier has not seen', () => {
    expect(toTracking('T1', { latest_status: { status: 'NotFound' } })).toBeNull();
    expect(toTracking('T1', undefined)).toBeNull();
  });

  it('does not pass on guessed dates, only the courier’s own', () => {
    expect(toTracking('T1', info('InTransit', [], { eta: '2027-01-09', source: '17TRACK' })).etaDate).toBeNull();
  });

  it('is asked about many parcels in one request', async () => {
    for (let n = 0; n < 45; n += 1) followed.set(`T${n}`, info('InTransit', []));
    const found = await Promise.all(Array.from({ length: 45 }, (_, n) => getTracking(`T${n}`, 'evri')));
    expect(found.map((t) => t.trackingNumber)).toEqual(Array.from({ length: 45 }, (_, n) => `T${n}`));
    expect(calls.map(({ items }) => items.length)).toEqual([40, 5]);
    expect(calls[0].headers['17token']).toBe(KEY);
    expect(calls[0].items[0]).toEqual({ number: 'T0', carrier: 100331 });
  });

  it('starts following a parcel it was never told about', async () => {
    expect(await getTracking('T1')).toBeNull();
    expect(paths()).toEqual(['gettrackinfo', 'register']);
    expect(await getTracking('T1')).toBeNull();
    expect(paths()).toEqual(['gettrackinfo', 'register', 'gettrackinfo']);
  });

  it('waits when it is asked too often', async () => {
    failWith = [new Response('', { status: 429 })];
    expect(await register([{ trackingNumber: 'T1' }])).toEqual([]);
    expect(paths()).toEqual(['register', 'register']);
  });

  it('keeps the tracking number and key out of errors', async () => {
    failWith = [Response.json({ code: -1, message: `About T1 ${KEY}` }, { status: 500 })];
    const error = await getTracking('T1').catch((e) => e);
    expect(error.message).toBe('17TRACK answered 500 (-1) to gettrackinfo');
  });
});

describe('parcels followed by 17TRACK', () => {
  const parcel = async (values) => {
    const customer = await Customer.create({ firstName: 'Ada', lastName: 'Obi', email: 'ada@example.org' });
    const order = await Order.create({ orderNumber: 'O1', customer, totalPence: 100, placedAt: new Date(), items: [{ name: 'Mug', quantity: 1, unitPricePence: 100 }] });
    return Shipment.create({ order, carrier: '17track', trackingNumber: 'T1', courier: 'royal_mail', promisedDate: day(2), ...values });
  };
  const sign = (body) => createHash('sha256').update(`${body}/${KEY}`).digest('hex');
  const tell = (event, signature) => {
    const body = JSON.stringify(event);
    return request(app).post('/api/webhooks/17track').set('content-type', 'application/json').set('sign', signature ?? sign(body)).send(body);
  };
  const update = { event: 'TRACKING_UPDATED', data: { number: 'T1', carrier: 11031, track_info: { shipping_info: { recipient_address: { city: 'Private town' } } } } };

  it('opens a case when the courier’s date slips, once', async () => {
    await parcel();
    followed.set('T1', info('Exception', [scan(1, 'Exception_Delayed', 'Delayed by snow')], { eta: day(6) }));
    expect((await tell(update)).body).toEqual({ result: 'processed' });
    expect((await tell(update)).body).toEqual({ result: 'duplicate' });
    expect(await DelayCase.find().lean()).toMatchObject([{ delayReason: 'late_eta', cause: 'weather', carrier: '17track' }]);
    expect(JSON.stringify(await WebhookEvent.find().lean())).not.toContain('Private town');
  });

  it('refuses a false signature', async () => {
    expect((await tell(update, 'a'.repeat(64))).status).toBe(401);
    expect((await tell(update, '')).status).toBe(401);
    expect((await tell(update, 'é')).status).toBe(401);
  });

  it('accepts a test message and unknown parcels', async () => {
    expect((await tell({ event: 'TEST' })).body).toEqual({ result: 'ignored' });
    expect((await tell({ event: 'X', data: 'text' })).body).toEqual({ result: 'ignored' });
    expect((await tell(update)).body).toEqual({ result: 'ignored' });
  });

  it('tells staff when tracking fails, then that it works again', async () => {
    await parcel();
    failWith = [new Response('', { status: 503 })];
    expect((await checkShipmentPage()).summary).toMatchObject({ failed: 1 });
    expect(await Alert.find({ status: 'open' }).lean()).toMatchObject([{ type: 'carrier_down', key: 'carrier_down' }]);
    await checkShipmentPage();
    expect(await Alert.countDocuments({ status: 'open' })).toBe(0);
  });

  it('clears that alert once no parcel is left to follow', async () => {
    await parcel();
    failWith = [new Response('', { status: 503 })];
    await checkShipmentPage();
    await Shipment.updateMany({}, { status: 'delivered' });
    expect((await checkShipmentPage()).summary.checked).toBe(0);
    expect(await Alert.countDocuments({ status: 'open' })).toBe(0);
  });

  it('keeps telling staff that the plan is used up', async () => {
    await parcel();
    refuse.T1 = -18019908;
    await checkShipmentPage();
    expect(await Alert.find({ status: 'open' }).lean()).toMatchObject([{ key: 'carrier_down:quota' }]);
  });

  it('deletes the parcel there when the customer’s data is deleted', async () => {
    await parcel();
    followed.set('T1', info('InTransit', []));
    await eraseCustomer((await Customer.findOne())._id);
    expect(followed.size).toBe(0);
    expect((await Shipment.findOne()).trackingNumber).toMatch(/^removed-/);
  });
});

describe('uploading orders', () => {
  const TITLES = ['orderNumber', 'firstName', 'lastName', 'email', 'language', 'item', 'amount', 'courier', 'trackingNumber', 'promisedDate', 'orderDate'];
  let n;
  const row = (values) => {
    n += 1;
    return { row: n + 1, ...Object.fromEntries(TITLES.map((key) => [key, ''])), orderNumber: `S${n}`, firstName: 'Ada', lastName: 'Obi', email: 'ada@example.org', item: 'Scarf', amount: '20', trackingNumber: `PARCEL${n}`, promisedDate: day(3), ...values };
  };
  let cookie;
  beforeEach(async () => {
    n = 0;
    cookie = `session=${createSessionToken(await User.create({ name: 'A', email: 'a@example.com', role: 'admin', passwordHash: 'x' }))}`;
  });
  const upload = async (rows, save = true) => (await request(app).post('/api/orders/upload').set('Cookie', cookie).send({ rows, save })).body.rows;
  const counts = () => Promise.all([Customer, Order, Shipment].map((M) => M.countDocuments()));

  it('saves nothing until told to, and nothing twice', async () => {
    const rows = [row({ language: 'Igbo', courier: 'royal mail', amount: '£1,020.50', trackingNumber: 'ab 123 456 789 gb' }), row()];
    expect((await upload(rows, false)).map((r) => r.status)).toEqual(['new', 'new']);
    expect(await counts()).toEqual([0, 0, 0]);
    expect(calls).toEqual([]);

    expect((await upload(rows)).map((r) => r.status)).toEqual(['added', 'added']);
    expect(await counts()).toEqual([1, 2, 2]);
    expect(await Customer.findOne().lean()).toMatchObject({ language: 'ig' });
    expect(await Order.findOne({ orderNumber: 'S1' }).lean()).toMatchObject({ totalPence: 102050 });
    expect(await Shipment.findOne({ courier: 'royal_mail' }).lean()).toMatchObject({ carrier: '17track', trackingNumber: 'AB123456789GB', promisedDate: day(3) });
    expect(calls).toHaveLength(1);
    expect(calls[0].items).toEqual([{ number: 'AB123456789GB', carrier: 11031 }, { number: 'PARCEL2' }]);

    expect((await upload(rows)).map((r) => r.status)).toEqual(['known', 'known']);
    expect(await counts()).toEqual([1, 2, 2]);
    expect(calls).toHaveLength(1);
  });

  it('adds the good rows and explains the others', async () => {
    const rows = [
      row(),
      row({ firstName: '', amount: 'free' }),
      row({ trackingNumber: '1.23457E+15' }),
      row({ language: 'Klingon', courier: 'My cousin' }),
      row({ promisedDate: '31/02/2027' }),
      row({ email: 'not an address' }),
      row({ trackingNumber: 'PARCEL1' }),
      row({ orderNumber: 'S1', email: 'other@example.org' }),
      row({ orderNumber: 'S1', amount: '21' }),
      row({ promisedDate: '2020-01-01' }),
    ];
    const result = await upload(rows);
    expect(result.map((r) => r.status)).toEqual(['added', ...Array(9).fill('problem')]);
    const problems = result.map((r) => r.problems.join('; '));
    expect(problems[1]).toBe('First name is missing; Amount must look like 20 or 20.50');
    expect(problems[2]).toContain('Excel has shortened');
    expect(problems[3]).toMatch(/Language must be.*Courier must be/);
    expect(problems[4]).toContain('Promised date must look like');
    expect(problems[5]).toBe('Email: Enter a valid email address');
    expect(problems[6]).toBe('Same tracking number as row 2');
    expect(problems[7]).toContain('another customer');
    expect(problems[8]).toContain('another amount');
    expect(problems[9]).toContain('Check the year');
    expect(await counts()).toEqual([1, 1, 1]);
  });

  it('allows two parcels in one order', async () => {
    expect((await upload([row(), row({ orderNumber: 'S1' })])).map((r) => r.status)).toEqual(['added', 'added']);
    expect(await counts()).toEqual([1, 1, 2]);
  });

  it('warns about a parcel that is already late', async () => {
    expect((await upload([row({ promisedDate: day(-2) })], false))[0].note).toContain('treat this parcel as late');
  });

  it('refuses numbers that belong to someone else', async () => {
    await upload([row()]);
    const [parcel, order] = await upload([row({ trackingNumber: 'PARCEL1' }), row({ orderNumber: 'S1', email: 'b@example.org' })]);
    expect(parcel.problems).toEqual(['This tracking number belongs to another order']);
    expect(order.problems).toEqual(['This order number belongs to another customer']);
  });

  it('saves the orders even if 17TRACK refuses a number or is down', async () => {
    refuse.PARCEL1 = -18019903;
    expect((await upload([row(), row()])).map((r) => r.note)).toEqual(['Saved, but 17TRACK could not tell which courier this is. Check the number and the courier', undefined]);
    failWith = [new Response('', { status: 500 })];
    expect((await upload([row()]))[0]).toMatchObject({ status: 'added', note: 'Saved. Tracking will start at the next 30-minute check' });
    expect(await Shipment.countDocuments()).toBe(3);
  });

  it('handles a full file', async () => {
    const rows = Array.from({ length: 200 }, (_, i) => row({ email: `c${i % 150}@example.org` }));
    expect((await upload(rows)).every((r) => r.status === 'added')).toBe(true);
    expect(await counts()).toEqual([150, 200, 200]);
    expect(calls.map(({ items }) => items.length)).toEqual([40, 40, 40, 40, 40]);
  });

  it('reads dates day first', () => {
    expect(['2027-01-05', '5/1/2027', '05.01.2027', '5 Jan 2027', '5th January 2027'].map(readDate)).toEqual(Array(5).fill('2027-01-05'));
    expect(['5/1/27', '13/13/2027', '30 Feb 2027', '5 Foo 2027', 'soon'].map(readDate)).toEqual(Array(5).fill(null));
  });

  it('reads amounts', () => {
    expect(['20', '£20.5', '1,200.50', '0'].map(readPence)).toEqual([2000, 2050, 120050, 0]);
    expect(['', '-1', '1,20', '20.555', '20 USD'].map(readPence)).toEqual(Array(5).fill(null));
  });
});
