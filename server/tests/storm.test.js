import { createHmac } from 'node:crypto';
import { AIMessage } from '@langchain/core/messages';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claude } from '../config/claude.js';
import { env } from '../config/env.js';
import { FakeCarrierParcel } from '../controllers/integrations/carrier/fakeCarrier.js';
import { carrier } from '../controllers/integrations/carrier/index.js';
import { FakeEmail } from '../controllers/integrations/email/fakeEmail.js';
import { publishJob } from '../controllers/integrations/qstash/index.js';
import { decideApproval } from '../controllers/services/approval.service.js';
import { callEmail } from '../controllers/services/ticket.service.js';
import Alert from '../models/Alert.js';
import Approval from '../models/Approval.js';
import Customer from '../models/Customer.js';
import DelayCase from '../models/DelayCase.js';
import Order from '../models/Order.js';
import Shipment from '../models/Shipment.js';
import Ticket from '../models/Ticket.js';
import app from '../server.js';
import { day, job, setSettings, STAFF } from './helpers/lateCase.js';
import { useDatabase } from './helpers/useDatabase.js';

vi.mock('../controllers/integrations/qstash/index.js', () => ({ publishJob: vi.fn() }));

useDatabase();

// The whole system at once, while everything is delivered several times and things
// keep breaking. Whatever happens, each customer must get each email exactly once.
const PARCELS = 4;
let queue, chance, random;

function seeded(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}
const unlucky = () => chance > 0 && random() < chance;
const crash = () => {
  throw new Error('storm');
};

const usage_metadata = { input_tokens: 10, output_tokens: 10, total_tokens: 20 };
const say = (value) => new AIMessage({ content: JSON.stringify(value), usage_metadata, response_metadata: { stop_reason: 'end_turn' } });

beforeEach(async () => {
  queue = [];
  chance = 0;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  publishJob.mockImplementation(async (name, body) => {
    if (unlucky()) crash();
    queue.push({ name, body });
  });
  vi.spyOn(claude, 'invoke').mockImplementation(async (_, { outputConfig }) => {
    if (unlucky()) crash();
    if (!outputConfig.format.schema.properties.cause) return say({ message: 'Hi {firstName}, order {orderNumber} is late because of snow. It is now due on {newEta}. Sorry.' });
    return say({ cause: 'weather', evidence: ['E1'], summary: 'Snow in Hull.' });
  });
  // Half of the failures lose the request, and half lose only the answer to it.
  const { exec } = mongoose.Query.prototype;
  vi.spyOn(mongoose.Query.prototype, 'exec').mockImplementation(async function run(...args) {
    if (unlucky()) crash();
    const result = await exec.apply(this, args);
    if (unlucky()) crash();
    return result;
  });
  await setSettings({ pilotMode: false, quietHoursStart: '00:00', quietHoursEnd: '00:00', incidentMinParcels: 50 });
});
afterEach(() => vi.restoreAllMocks());

const times = (most) => Array.from({ length: 1 + Math.floor(random() * most) });

function webhook(event) {
  const body = JSON.stringify(event);
  const signature = createHmac('sha256', env.CARRIER_WEBHOOK_SECRET).update(body).digest('hex');
  return request(app).post('/api/webhooks/carrier').set({ 'content-type': 'application/json', 'x-carrier-signature': signature }).send(body);
}

// Delivers up to three copies at once, and tries again after a failure, as the
// carrier and QStash do.
async function insist(call) {
  for (let i = 0; i < 4; i += 1) {
    const answers = await Promise.all(times(3).map(call));
    if (answers.some(({ status }) => status === 200)) return;
  }
}
async function drain() {
  for (let i = 0; queue.length && i < 400; i += 1) {
    const [next] = queue.splice(Math.floor(random() * queue.length), 1); // any order
    await insist(() => job(next.name, next.body));
  }
}
// Locks left by a crash run out by themselves. This is that time passing.
async function timePasses() {
  const past = new Date(0);
  await DelayCase.collection.updateMany({ lockedUntil: { $exists: true } }, { $set: { lockedUntil: past } });
  await mongoose.connection.collection('agentruns').updateMany({ leaseUntil: { $exists: true } }, { $set: { leaseUntil: past } });
}
async function decide() {
  for (const { _id } of await Approval.collection.find({ status: 'pending' }).toArray()) {
    await Promise.allSettled(times(2).map(() => decideApproval(_id, { decision: 'approved' }, STAFF)));
  }
}
async function halfHour() {
  await insist(() => job('check-shipments'));
  await drain();
  await decide();
  await drain();
  await timePasses();
}
async function calmly(work) {
  const before = chance;
  chance = 0;
  const result = await work();
  chance = before;
  return result;
}

const emailsTo = async (n, pattern) => (await FakeEmail.find({ to: `p${n}@example.org` }).lean()).filter((e) => pattern.test(e.text)).length;

describe('a storm of repeats and failures', () => {
  it.each([[1, 0], [3, 0.03], [6, 0.08]])('sends each email exactly once (storm %i, failure rate %d)', async (seed, rate) => {
    random = seeded(seed);
    for (let n = 1; n <= PARCELS; n += 1) {
      const customer = await Customer.create({ firstName: 'Ada', lastName: `P${n}`, email: `p${n}@example.org` });
      // The first is a high-value order, so staff have to approve its message.
      const order = await Order.create({ orderNumber: `O${n}`, customer, totalPence: n === 1 ? 9000 : 1000, placedAt: new Date() });
      await FakeCarrierParcel.create({ trackingNumber: `T${n}`, status: 'in_transit', etaDate: day(3), events: [] });
      await Shipment.create({ order, carrier: carrier.name, trackingNumber: `T${n}`, promisedDate: day(3), etaDate: day(3), etaVersion: 1 });
    }
    const all = [1, 2, 3, 4];

    chance = rate;
    const slips = await calmly(() => Promise.all(all.map((n) => carrier.addScan(`T${n}`, { status: 'exception', description: 'Heavy snow', location: 'Hull', etaDate: day(6) }))));
    await Promise.all(slips.map((event) => insist(() => webhook(event))));
    for (let i = 0; i < 4; i += 1) await halfHour();
    await calmly(halfHour); // the storm passes for a while
    await calmly(halfHour);
    for (const n of all) expect(await calmly(() => emailsTo(n, /running late|is late/))).toBe(1);

    const arrivals = await calmly(() => Promise.all(all.map((n) => carrier.addScan(`T${n}`, { status: 'delivered', description: 'Delivered', location: 'Hull' }))));
    await Promise.all(arrivals.map((event) => insist(() => webhook(event))));
    for (let i = 0; i < 4; i += 1) await halfHour();
    await calmly(halfHour);
    await calmly(halfHour);

    chance = 0;
    for (const n of all) {
      expect(await emailsTo(n, /running late|is late/)).toBe(1);
      expect(await emailsTo(n, /as delivered/)).toBe(1);
    }
    expect(await FakeEmail.countDocuments()).toBe(8);
    expect(await DelayCase.find().distinct('closedReason')).toEqual(['delivered']);
    expect(await DelayCase.countDocuments()).toBe(PARCELS);
    expect(await Ticket.countDocuments()).toBe(PARCELS);
    expect(await Ticket.distinct('status')).toEqual(['solved']);
    expect(await Approval.countDocuments({ status: 'approved' })).toBe(1);
    // Problems reported during the storm clear themselves once it is over, at the latest
    // when the next email works, because clearing an alert can itself fail in the storm.
    await callEmail(async () => {});
    expect(await Alert.distinct('key', { status: 'open', type: { $ne: 'claude_unavailable' } })).toEqual([]);
  }, 60_000);
});
