import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createSessionToken } from '../controllers/services/auth.service.js';
import { getDashboard } from '../controllers/services/dashboard.service.js';
import { countShipments } from '../controllers/services/shipment.service.js';
import AgentRun from '../models/AgentRun.js';
import DelayCase from '../models/DelayCase.js';
import JobRun from '../models/JobRun.js';
import Order from '../models/Order.js';
import Shipment from '../models/Shipment.js';
import User from '../models/User.js';
import { buildSampleData } from '../scripts/sampleData.js';
import { seedDatabase } from '../scripts/seedDatabase.js';
import app from '../server.js';
import { useDatabase } from './helpers/useDatabase.js';

useDatabase();

let get;
beforeEach(async () => {
  const user = await User.create({ name: 'Sam', email: 'sam@example.com', passwordHash: 'unused' });
  get = (path) => request(app).get(`/api${path}`).set('Cookie', `session=${createSessionToken(user)}`);
});

const numbers = (items) => items.map(({ order }) => order.orderNumber).sort();
const expected = (test) => buildSampleData().parcels.filter(test).map(({ order }) => order.orderNumber).sort();
const addCase = async (orderNumber, values) => {
  const order = await Order.findOne({ orderNumber });
  const shipment = await Shipment.findOne({ order: order._id });
  return DelayCase.create({ shipment, order, customer: order.customer, delayReason: 'late_eta', ...values });
};

describe('the parcel list', () => {
  beforeEach(() => seedDatabase());

  it('calls exactly the same parcels late as the delay rules do', async () => {
    const { body } = await get('/shipments?group=late&limit=100');
    expect(numbers(body.items)).toEqual(expected((parcel) => parcel.expected));
    expect(body.items.every(({ late }) => late)).toBe(true);
  });

  it('puts every other parcel in the right group, and counts them all', async () => {
    const finished = ['delivered', 'cancelled', 'returned'];
    const onTime = (await get('/shipments?group=on_time')).body;
    const delivered = (await get('/shipments?group=delivered')).body;
    expect(numbers(onTime.items)).toEqual(expected((p) => !p.expected && !finished.includes(p.tracking.status)));
    expect(onTime.items.some(({ late }) => late)).toBe(false);
    expect(numbers(delivered.items)).toEqual(expected((p) => p.tracking.status === 'delivered'));
    const all = buildSampleData().parcels;
    expect(onTime.counts).toEqual({ all: all.length, late: all.filter((p) => p.expected).length, on_time: onTime.total, delivered: delivered.total });
  });

  it('is found by order, tracking number or customer, within a group', async () => {
    const find = async (search, group = 'all') => numbers((await get(`/shipments?group=${group}&search=${encodeURIComponent(search)}`)).body.items);
    expect(await find('DEMO-1003')).toEqual(['DEMO-1003']);
    expect(await find('fake1003')).toEqual(['DEMO-1003']);
    expect(await find('claire dubois')).toEqual(['DEMO-1012']);
    expect(await find('claire', 'on_time')).toEqual([]);
    expect(await find('.*')).toEqual([]);
  });

  it('leaves out parcels of a customer whose data was deleted', async () => {
    const before = await countShipments();
    await Shipment.updateOne({ trackingNumber: 'FAKE1001GB' }, { erasedAt: new Date() });
    expect(await countShipments()).toEqual({ ...before, all: before.all - 1, on_time: before.on_time - 1 });
  });

  it('shows one parcel with its latest case', async () => {
    const { shipment } = await addCase('DEMO-1006', { cause: 'customs_hold' });
    const { body } = await get(`/shipments/${shipment._id}`);
    expect(body.shipment).toMatchObject({ late: true, trackingNumber: 'FAKE1006GB', order: { orderNumber: 'DEMO-1006', customer: { firstName: 'Sofia' } } });
    expect(body.case).toMatchObject({ cause: 'customs_hold', stage: 'detected' });
    expect((await get(`/shipments/${'0'.repeat(24)}`)).status).toBe(404);
  });

  it('refuses filters it does not know', async () => {
    for (const query of ['?group=lost', '?group[$ne]=late', '?late=1']) expect((await get(`/shipments${query}`)).status).toBe(400);
  });
});

describe('the dashboard numbers', () => {
  it('are empty before anything has happened', async () => {
    const { status, body } = await get('/metrics/dashboard');
    expect(status).toBe(200);
    expect(body).toMatchObject({ lastCheckAt: null, parcels: { all: 0, late: 0, on_time: 0, delivered: 0 }, causes: [], today: [] });
    expect(body.days).toHaveLength(14);
    expect(body.days.every(({ count }) => count === 0)).toBe(true);
  });

  it('count each late parcel on the UK day it was found, with its cause', async () => {
    await seedDatabase();
    const now = new Date('2027-07-15T10:00:00Z');
    await Promise.all([
      addCase('DEMO-1006', { cause: 'weather', createdAt: '2027-07-15T08:00:00Z' }),
      addCase('DEMO-1007', { cause: 'weather', createdAt: '2027-07-13T23:30:00Z' }), // already the 14th in the UK
      addCase('DEMO-1008', { cause: 'unknown', createdAt: '2027-07-02T00:30:00Z' }),
      addCase('DEMO-1009', { cause: 'customs_hold', createdAt: '2027-07-01T12:00:00Z' }), // one day too old
    ]);
    const { days, causes } = await getDashboard(now);
    expect([days[0].day, days.at(-1).day]).toEqual(['2027-07-02', '2027-07-15']);
    expect(days.filter(({ count }) => count)).toEqual([{ day: '2027-07-02', count: 1 }, { day: '2027-07-14', count: 1 }, { day: '2027-07-15', count: 1 }]);
    expect(causes).toEqual([{ cause: 'weather', count: 2 }, { cause: 'unknown', count: 1 }]);
  });

  it('list what the agent did today, newest first', async () => {
    await seedDatabase();
    const now = new Date('2027-01-15T15:00:00Z');
    await JobRun.create({ _id: 'check-shipments', lastFinishedAt: now });
    const first = await addCase('DEMO-1006', { createdAt: '2027-01-15T09:00:00Z' });
    await addCase('DEMO-1007', { createdAt: '2027-01-14T20:00:00Z', status: 'closed', closedReason: 'solved_by_staff', closedAt: '2027-01-15T10:00:00Z' });
    await addCase('DEMO-1008', { createdAt: '2027-01-14T20:00:00Z', status: 'closed', closedReason: 'delivered', closedAt: '2027-01-15T11:00:00Z' });
    await AgentRun.create({ delayCase: first, threadId: 'a', status: 'completed', finishedAt: '2027-01-15T09:02:00Z' });
    const { today, lastCheckAt } = await getDashboard(now);
    expect(today.map(({ type, orderNumber }) => [type, orderNumber])).toEqual([['closed', 'DEMO-1008'], ['investigated', 'DEMO-1006'], ['found', 'DEMO-1006']]);
    expect(lastCheckAt).toEqual(now);
  });
});
