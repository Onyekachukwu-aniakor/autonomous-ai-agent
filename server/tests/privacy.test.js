import mongoose from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decideNextStep } from '../controllers/services/approval.service.js';
import { createSessionToken } from '../controllers/services/auth.service.js';
import { getMetrics } from '../controllers/services/metrics.service.js';
import { eraseCustomer, removeOldData } from '../controllers/services/privacy.service.js';
import Alert from '../models/Alert.js';
import Approval from '../models/Approval.js';
import Customer from '../models/Customer.js';
import DelayCase from '../models/DelayCase.js';
import Order from '../models/Order.js';
import Outbox from '../models/Outbox.js';
import Shipment from '../models/Shipment.js';
import Ticket from '../models/Ticket.js';
import User from '../models/User.js';
import WebhookEvent from '../models/WebhookEvent.js';
import app from '../server.js';
import { approve, customerWrites, day, deliver, emails, job, lateCase, load, message, send, setSettings } from './helpers/lateCase.js';
import { useDatabase } from './helpers/useDatabase.js';

vi.mock('../controllers/integrations/qstash/index.js', () => ({ publishJob: vi.fn() }));

useDatabase();

const cookies = {};
beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await setSettings({ pilotMode: true, quietHoursStart: '00:00', quietHoursEnd: '00:00' });
  for (const role of ['admin', 'agent']) {
    cookies[role] = `session=${createSessionToken(await User.create({ name: role, email: `${role}@example.com`, role, passwordHash: 'unused' }))}`;
  }
});
afterEach(() => vi.restoreAllMocks());

const ada = () => Customer.findOne().sort({ _id: 1 }).lean();
const erase = async (role = 'admin') => request(app).delete(`/api/customers/${(await ada())._id}`).set('Cookie', cookies[role]);

// Every one of our collections as text. The other two stand in for the carrier's
// and Resend's own systems.
async function everything() {
  const ours = Object.values(mongoose.models).filter(({ modelName }) => !/^Fake|^User$/.test(modelName));
  return JSON.stringify(await Promise.all(ours.map((model) => model.find().lean())));
}
const PERSONAL = /Ada|Obi|ada@example\.org|\bT1\b|Heavy snow|Hull|flat nine/;

// Ada was told, answered, and wrote a second email of her own.
async function toldCustomer() {
  const { id, shipment } = await lateCase();
  await WebhookEvent.create({ source: 'fake-carrier', eventId: 'e1', payload: { eventId: 'e1', trackingNumber: 'T1', recipient: 'Ada Obi' } });
  await decideNextStep(id);
  const { draft } = await Approval.findOne().lean();
  await approve({ editedText: `${draft} Ada, do write back.` });
  await send();
  const { ticketId } = await load(id);
  await customerWrites(ticketId, 'I am Ada Obi, flat nine');
  await Ticket.create({ externalId: 'email:x', requester: { email: 'ada@example.org', name: 'Ada' }, subject: 'Hello from Ada', comments: [{ author: 'customer', public: true, body: 'flat nine', requestId: 'received-2' }] });
  return { id, shipment };
}

describe('deleting a customer’s data', () => {
  it('is for admins only', async () => {
    await lateCase();
    expect((await erase('agent')).status).toBe(403);
    expect((await ada()).firstName).toBe('Ada');
    expect((await request(app).delete(`/api/customers/${'a'.repeat(24)}`).set('Cookie', cookies.admin)).status).toBe(404);
  });

  it('leaves no personal data anywhere, but keeps the figures', async () => {
    const { id } = await toldCustomer();
    expect(await everything()).toMatch(PERSONAL);
    const before = await getMetrics({});

    const { status, body } = await erase();
    expect(status).toBe(200);
    expect(body.customer).toMatchObject({ firstName: 'Deleted', acceptsUpdates: false, erasedBy: { name: 'admin' } });
    // One we sent, one reply and one new email.
    expect(body.customer.erasedEmailIds).toHaveLength(3);
    expect(body.customer.erasedEmailIds).toContain('received-2');

    expect(await everything()).not.toMatch(PERSONAL);
    expect(await Ticket.countDocuments()).toBe(0);
    expect(await load(id)).toMatchObject({ status: 'closed', closedReason: 'data_deleted', cause: 'weather' });
    const after = await getMetrics({});
    expect(after.messages).toBe(before.messages);
    expect(after.cases).toEqual(before.cases);
    expect(after.decisions).toEqual(before.decisions);
    expect(await Order.findOne().lean()).toMatchObject({ orderNumber: 'O1', totalPence: 1000 });
  });

  it('stops everything still waiting, and the parcel is left alone from then on', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    await approve();
    const { _id: waiting } = await message();
    expect((await erase()).status).toBe(200);
    expect(await Outbox.findById(waiting).lean()).toMatchObject({ status: 'cancelled', payload: { text: '[removed]' } });

    await job('send-message', { messageId: waiting.toString() }).expect(200);
    await job('update-ticket', { caseId: id }).expect(200);
    await job('investigate-case', { caseId: id }).expect(200);
    await deliver();
    await job('check-shipments').expect(200);
    expect(await emails()).toEqual([]);
    expect(await DelayCase.countDocuments()).toBe(1);
    expect(await Ticket.countDocuments()).toBe(0);
    expect(await Alert.countDocuments()).toBe(0);
    expect(await everything()).not.toMatch(PERSONAL);
  });

  it('can be repeated, and finishes one that was cut off', async () => {
    await toldCustomer();
    vi.spyOn(Ticket, 'deleteMany').mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('crash'));
    expect((await erase()).status).toBe(500);
    expect((await ada()).firstName).toBe('Ada'); // so that a repeat still finds everything
    expect((await erase()).body.customer.erasedEmailIds).toHaveLength(3);
    expect(await everything()).not.toMatch(PERSONAL);
    expect((await erase()).status).toBe(200);
  });

  it('waits while an email is on its way', async () => {
    const { id } = await toldCustomer();
    await Ticket.updateOne({ externalId: id }, { 'comments.1.email.status': 'sending', 'comments.1.email.triedAt': new Date() });
    expect((await erase()).status).toBe(409);
    expect((await ada()).firstName).toBe('Ada');
  });

  it('leaves other customers alone', async () => {
    await toldCustomer();
    const bola = await Customer.create({ firstName: 'Bola', lastName: 'Ade', email: 'bola@example.org' });
    const order = await Order.create({ orderNumber: 'O2', customer: bola, totalPence: 1, placedAt: new Date() });
    await Shipment.create({ order, carrier: 'fake-carrier', trackingNumber: 'T2', promisedDate: day(3) });
    await Ticket.create({ externalId: 'email:y', customer: bola, requester: { email: 'ada@example.org' }, subject: 'Bola’s ticket' });
    await erase();
    const text = await everything();
    for (const kept of ['Bola', 'bola@example.org', 'T2', 'Bola’s ticket']) expect(text).toContain(kept);
  });

  it('is not undone by an edit, a search or the shop sending the order again', async () => {
    await toldCustomer();
    const { _id } = await ada();
    await erase();
    expect((await request(app).patch(`/api/customers/${_id}`).set('Cookie', cookies.admin).send({ firstName: 'Ada' })).status).toBe(409);
    expect((await request(app).get('/api/customers').set('Cookie', cookies.admin)).body.total).toBe(0);
    const again = {
      customer: { firstName: 'Ada', lastName: 'Obi', email: 'ada@example.org' },
      order: { orderNumber: 'O1', items: [{ name: 'Scarf', quantity: 1, unitPricePence: 1000 }], totalPence: 1000, placedAt: new Date().toISOString() },
      parcel: { trackingNumber: 'T1', promisedDate: day(3) },
    };
    expect((await request(app).post('/api/orders').set('Cookie', cookies.admin).send(again)).status).toBe(409);
    expect(await everything()).not.toMatch(PERSONAL);
    // A new order is a new customer.
    const fresh = { ...again, order: { ...again.order, orderNumber: 'O9' }, parcel: { ...again.parcel, trackingNumber: 'T9' } };
    expect((await request(app).post('/api/orders').set('Cookie', cookies.admin).send(fresh)).status).toBe(201);
  });
});

describe('time limits', () => {
  const later = (months, days = 0) => {
    const date = new Date();
    date.setUTCMonth(date.getUTCMonth() + months);
    date.setUTCDate(date.getUTCDate() + days);
    return date;
  };
  async function closedCase() {
    const told = await toldCustomer();
    await deliver();
    await job('check-shipments').expect(200); // finds the customer's reply
    await job('check-shipments').expect(200); // closes the case
    expect((await load(told.id)).status).toBe('closed');
    await Ticket.updateMany({}, { status: 'solved' });
    return told;
  }

  it('changes nothing before 12 months', async () => {
    await closedCase();
    const before = await everything();
    await removeOldData(later(12, -3));
    expect(await everything()).toBe(before);
  });

  it('removes the words of an old case and an old customer’s details after 12 months', async () => {
    const { id } = await closedCase();
    await removeOldData(later(12, 3));
    expect(await everything()).not.toMatch(PERSONAL);
    expect(await load(id)).toMatchObject({ closedReason: 'delivered', cause: 'weather' });
    expect((await ada()).erasedBy).toBeUndefined();
    expect(await Alert.countDocuments()).toBe(0);
  });

  it('keeps the details of someone who has ordered since, but not the old messages', async () => {
    await closedCase();
    const customer = await ada();
    await Order.create({ orderNumber: 'O2', customer, totalPence: 1, placedAt: later(6) });
    await removeOldData(later(12, 3));
    expect(await ada()).toMatchObject({ firstName: 'Ada', email: 'ada@example.org' });
    expect(await Ticket.countDocuments()).toBe(0);
    expect((await Outbox.distinct('payload.text'))).toEqual(['[removed]']);
    expect((await Approval.distinct('draft'))).toEqual(['[removed]']);
  });

  it('never touches an open case, however old', async () => {
    await lateCase();
    const before = await everything();
    await removeOldData(later(30));
    expect(await everything()).toBe(before);
  });

  it('cleans up again after work that was under way during a deletion', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    await eraseCustomer((await ada())._id);
    await Approval.updateMany({}, { draft: 'Hi Ada' });
    await job('check-shipments').expect(200);
    expect(await everything()).not.toMatch(PERSONAL);
  });

  it('tells staff if it fails, without stopping the parcel check', async () => {
    await lateCase();
    const broken = vi.spyOn(Customer, 'aggregate').mockRejectedValue(new Error('down'));
    await job('check-shipments').expect(200);
    expect(await Alert.findOne({ status: 'open' }).lean()).toMatchObject({ key: 'job_failed:remove-old-data' });
    broken.mockRestore();
    await job('check-shipments').expect(200);
    expect(await Alert.countDocuments({ status: 'open' })).toBe(0);
  });

  it('lets the database delete raw webhook data after 30 days', async () => {
    const indexes = await WebhookEvent.collection.indexes();
    expect(indexes).toContainEqual(expect.objectContaining({ key: { createdAt: 1 }, expireAfterSeconds: 2_592_000 }));
  });
});
