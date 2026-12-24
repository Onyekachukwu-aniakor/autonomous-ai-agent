import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createSessionToken } from '../controllers/services/auth.service.js';
import Customer from '../models/Customer.js';
import Order from '../models/Order.js';
import Shipment from '../models/Shipment.js';
import User from '../models/User.js';
import app from '../server.js';
import { useDatabase } from './helpers/useDatabase.js';

useDatabase();

let admin, agent;
const as = (user, method, path, body) =>
  request(app)[method](`/api${path}`).set('Cookie', `session=${createSessionToken(user)}`).send(body);

beforeEach(async () => {
  [admin, agent] = await User.create([
    { name: 'Admin', email: 'admin@example.com', role: 'admin', passwordHash: 'unused' },
    { name: 'Agent', email: 'agent@example.com', role: 'agent', passwordHash: 'unused' },
  ]);
});

describe('adding orders', () => {
  const sample = () => ({
    customer: { firstName: 'Ada', lastName: 'Obi', email: 'ada@example.com' },
    order: {
      orderNumber: 'SHOP-1',
      items: [{ name: 'Mug', quantity: 2, unitPricePence: 900 }],
      totalPence: 2150,
      placedAt: '2026-12-24T10:00:00Z',
    },
    parcel: { trackingNumber: 'TRACK-1', promisedDate: '2026-12-29' },
  });
  const add = (body, user = admin) => as(user, 'post', '/orders', body);
  const counts = () => Promise.all([Customer, Order, Shipment].map((M) => M.countDocuments()));

  it('is for admins only', async () => {
    expect((await add(sample(), agent)).status).toBe(403);
    expect(await counts()).toEqual([0, 0, 0]);
  });

  it('saves the customer, order and parcel', async () => {
    const res = await add(sample());

    expect(res.status).toBe(201);
    expect(res.body.customer).toMatchObject({ language: 'en', timeZone: 'Europe/London', acceptsUpdates: true });
    expect(res.body.order).toMatchObject({ orderNumber: 'SHOP-1', totalPence: 2150, currency: 'GBP' });
    expect(res.body.shipment).toMatchObject({ status: 'pending', promisedDate: '2026-12-29', etaVersion: 0 });
  });

  it('saves a repeated order once, even when sent at the same moment', async () => {
    const results = await Promise.all([1, 2, 3, 4].map(() => add(sample())));

    expect(results.map((r) => r.status).sort()).toEqual([200, 200, 200, 201]);
    expect(await counts()).toEqual([1, 1, 1]);
  });

  it('adds a second parcel, and keeps an opt-out', async () => {
    await add(sample());
    await Customer.updateOne({}, { acceptsUpdates: false });
    const second = sample();
    second.parcel.trackingNumber = 'TRACK-2';

    const res = await add(second);

    expect(res.status).toBe(201);
    expect(res.body.customer.acceptsUpdates).toBe(false);
    expect(await counts()).toEqual([1, 1, 2]);
  });

  it('refuses numbers that belong to someone else', async () => {
    await add(sample());
    const sameParcel = sample();
    sameParcel.order.orderNumber = 'SHOP-2';
    const sameOrder = sample();
    sameOrder.customer.email = 'other@example.com';
    sameOrder.parcel.trackingNumber = 'TRACK-3';

    expect((await add(sameParcel)).status).toBe(409);
    expect((await add(sameOrder)).status).toBe(409);
    expect(await Order.countDocuments()).toBe(1);
    expect(await Shipment.countDocuments()).toBe(1);
  });

  it.each([
    ['a date that does not exist', (b) => (b.parcel.promisedDate = '2027-02-30')],
    ['part pennies', (b) => (b.order.totalPence = 21.5)],
    ['an unknown time zone', (b) => (b.customer.timeZone = 'Mars/Base')],
    ['no items', (b) => (b.order.items = [])],
  ])('rejects %s', async (name, change) => {
    const body = sample();
    change(body);
    expect((await add(body)).status).toBe(400);
  });
});

describe('managing staff', () => {
  const password = 'correct horse battery';
  const login = (email, pass) => request(app).post('/api/auth/login').send({ email, password: pass });

  it('is for admins only', async () => {
    expect((await as(agent, 'get', '/users')).status).toBe(403);
    expect((await as(agent, 'patch', `/users/${agent.id}`, { role: 'admin' })).status).toBe(403);
  });

  it('adds and lists staff without revealing password data', async () => {
    const res = await as(admin, 'post', '/users', { name: 'New', email: 'new@example.com', role: 'agent', password });
    expect(res.status).toBe(201);

    const list = await as(admin, 'get', '/users');
    expect(list.body.users.map((u) => u.name)).toEqual(['Admin', 'Agent', 'New']);
    expect(JSON.stringify([res.body, list.body])).not.toMatch(/hash|\$2/i);
  });

  it('switches someone off at once, and their old login stays dead if they return', async () => {
    const oldLogin = createSessionToken(agent);
    const me = () => request(app).get('/api/auth/me').set('Cookie', `session=${oldLogin}`);
    expect((await me()).status).toBe(200);

    await as(admin, 'patch', `/users/${agent.id}`, { active: false });
    expect((await me()).status).toBe(401);

    await as(admin, 'patch', `/users/${agent.id}`, { active: true });
    expect((await me()).status).toBe(401);
  });

  it('resets a password, ends old logins, and refuses switched-off staff', async () => {
    const oldLogin = createSessionToken(agent);
    await as(admin, 'patch', `/users/${agent.id}`, { password });

    expect((await request(app).get('/api/auth/me').set('Cookie', `session=${oldLogin}`)).status).toBe(401);
    expect((await login(agent.email, password)).status).toBe(200);

    await as(admin, 'patch', `/users/${agent.id}`, { active: false });
    expect((await login(agent.email, password)).status).toBe(401);
  });

  it('stops an admin locking themselves out', async () => {
    expect((await as(admin, 'patch', `/users/${admin.id}`, { active: false })).status).toBe(409);
    expect((await as(admin, 'patch', `/users/${admin.id}`, { role: 'agent' })).status).toBe(409);
    expect((await as(admin, 'patch', `/users/${admin.id}`, { name: 'Boss' })).status).toBe(200);
  });

  it('keeps accounts made before these fields existed working', async () => {
    await User.collection.updateOne({ _id: admin._id }, { $unset: { active: 1, sessionVersion: 1 } });

    const res = await as(await User.findById(admin._id), 'get', '/users');
    expect(res.status).toBe(200);
    expect(res.body.users[0].active).toBe(true);
  });
});
