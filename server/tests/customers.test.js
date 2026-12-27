import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeEmail } from '../controllers/integrations/email/fakeEmail.js';
import { decideNextStep } from '../controllers/services/approval.service.js';
import { createSessionToken } from '../controllers/services/auth.service.js';
import Approval from '../models/Approval.js';
import Customer from '../models/Customer.js';
import Order from '../models/Order.js';
import Outbox from '../models/Outbox.js';
import Ticket from '../models/Ticket.js';
import User from '../models/User.js';
import app from '../server.js';
import { approve, emails, lateCase, load, message, send, setSettings } from './helpers/lateCase.js';
import { useDatabase } from './helpers/useDatabase.js';

vi.mock('../controllers/integrations/qstash/index.js', () => ({ publishJob: vi.fn() }));

useDatabase();

let staff, cookie;
beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await setSettings({ pilotMode: true, quietHoursStart: '00:00', quietHoursEnd: '00:00' });
  staff = await User.create({ name: 'Sam', email: 'sam@example.com', role: 'agent', passwordHash: 'unused' });
  cookie = `session=${createSessionToken(staff)}`;
});
afterEach(() => vi.restoreAllMocks());

const get = (path, query) => request(app).get(`/api${path}`).query(query).set('Cookie', cookie);
const ada = () => Customer.findOne({ firstName: 'Ada' }).lean();
const change = async (body) => request(app).patch(`/api/customers/${(await ada())._id}`).set('Cookie', cookie).send(body);
const pending = () => Approval.countDocuments({ status: 'pending' });

describe('changing a customer', () => {
  it('needs a login, a real customer and valid details', async () => {
    await lateCase();
    expect((await request(app).get('/api/customers')).status).toBe(401);
    expect((await request(app).patch(`/api/customers/${(await ada())._id}`).send({ acceptsUpdates: false })).status).toBe(401);
    expect((await get(`/customers/${'a'.repeat(24)}`)).status).toBe(404);
    for (const body of [{}, { email: 'nope' }, { timeZone: 'Mars/Base' }, { language: 'english' }, { firstName: ' ' }, { updatesChangedBy: 'x' }]) {
      expect((await change(body)).status).toBe(400);
    }
    expect(await ada()).toMatchObject({ email: 'ada@example.org', acceptsUpdates: true });
  });

  it('shows their orders, cases and tickets', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    await approve();
    await send();
    const { body } = await get(`/customers/${(await ada())._id}`);
    expect(body.customer.firstName).toBe('Ada');
    expect(body.orders).toMatchObject([{ orderNumber: 'O1', parcels: [{ trackingNumber: 'T1' }] }]);
    expect(body.cases).toMatchObject([{ _id: id, order: { orderNumber: 'O1' } }]);
    expect(body.tickets).toMatchObject([{ subject: 'Your order O1' }]);
    expect(JSON.stringify(body)).not.toContain('replyKey');
  });

  it('withdraws what staff were asked to approve when updates are turned off, and asks again when on', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    expect(await pending()).toBe(1);

    const off = await change({ acceptsUpdates: false });
    expect(off.body.customer).toMatchObject({ acceptsUpdates: false, updatesChangedBy: { name: 'Sam' } });
    expect(await pending()).toBe(0);
    expect((await load(id)).stage).toBe('investigated');
    expect(await decideNextStep(id)).toBe('nothing_to_send');

    await change({ acceptsUpdates: true });
    expect(await pending()).toBe(1);
    await approve();
    expect(await send()).toBe('sent');
    expect(await emails()).toHaveLength(1);
  });

  it('stops a message that was already approved', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    await approve();
    await change({ acceptsUpdates: false });
    expect(await send()).toBe('cancel');
    expect(await emails()).toEqual([]);

    await change({ acceptsUpdates: true });
    await approve();
    expect(await send()).toBe('sent');
  });

  it('cancels a waiting holding message', async () => {
    await setSettings({ pilotMode: false, holdingMessages: true });
    const { id } = await lateCase({ totalPence: 9000 });
    await decideNextStep(id);
    expect((await message('holding')).status).toBe('pending');
    await change({ acceptsUpdates: false });
    expect((await message('holding')).status).toBe('cancelled');
    expect(await Outbox.countDocuments({ status: 'pending' })).toBe(0);
  });

  it('sends later replies on old tickets to the new address', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    await approve();
    await send();
    expect((await change({ email: 'New@Example.org', lastName: 'Eze' })).status).toBe(200);

    const { ticketId } = await load(id);
    expect((await Ticket.findById(ticketId)).requester).toMatchObject({ name: 'Ada Eze', email: 'new@example.org' });
    const reply = await request(app).post(`/api/tickets/${ticketId}/replies`).set('Cookie', cookie).send({ text: 'Hello', requestId: crypto.randomUUID() });
    expect(reply.status).toBe(200);
    expect(JSON.stringify(await FakeEmail.findOne().sort({ _id: -1 }).lean())).toContain('new@example.org');
  });

  it('leaves another address the customer wrote from alone', async () => {
    await lateCase();
    const { _id } = await ada();
    await Ticket.create({ externalId: 'email:1', customer: _id, requester: { name: 'A.', email: 'work@example.org' }, subject: 'Hi' });
    await change({ email: 'new@example.org', firstName: 'Adaeze' });
    expect((await Ticket.findOne()).requester).toMatchObject({ name: 'A.', email: 'work@example.org' });
  });

  it('refuses an address in use, or a change while an email is on its way', async () => {
    const { id } = await lateCase();
    await Customer.create({ firstName: 'Bo', lastName: 'Li', email: 'bo@example.org' });
    expect((await change({ email: 'bo@example.org' })).status).toBe(409);

    const email = { status: 'sending', key: 'k', triedAt: new Date() };
    await Ticket.create({ externalId: id, customer: (await ada())._id, requester: { name: 'Ada Obi', email: 'ada@example.org' }, subject: 'Hi', comments: [{ author: 'agent', public: true, body: 'Hi', email }] });
    expect((await change({ email: 'new@example.org' })).status).toBe(409);
    expect((await change({ language: 'fr' })).status).toBe(200);
    expect((await ada()).email).toBe('ada@example.org');
  });
});

describe('search', () => {
  beforeEach(async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    await approve();
    await send();
    const bo = await Customer.create({ firstName: 'Bo', lastName: 'Obi', email: 'bo@example.org' });
    await Order.create({ orderNumber: 'X2', customer: bo, totalPence: 100, placedAt: new Date() });
    await Ticket.create({ externalId: 'email:1', requester: { name: 'Cy', email: 'cy@example.org' }, subject: 'Opening hours (Sunday)' });
  });
  const found = async (path, search, extra) => (await get(path, { search, ...extra })).body.items;

  it.each(['o1', 'T1', 'ada', 'obi ADA', 'ada@example'])('finds a case, ticket and customer by "%s"', async (text) => {
    expect(await found('/cases', text)).toMatchObject([{ order: { orderNumber: 'O1' } }]);
    expect(await found('/tickets', text)).toMatchObject([{ subject: 'Your order O1' }]);
    expect(await found('/customers', text)).toMatchObject([{ firstName: 'Ada' }]);
  });

  it('finds customers whose parcels are not late, and tickets from strangers', async () => {
    expect(await found('/customers', 'X2')).toMatchObject([{ firstName: 'Bo' }]);
    expect(await found('/customers', 'obi')).toHaveLength(2);
    expect(await found('/tickets', 'cy@')).toHaveLength(1);
    expect(await found('/tickets', '(sunday)')).toHaveLength(1);
  });

  it('works together with the filters', async () => {
    expect(await found('/cases', 'ada', { status: 'closed' })).toEqual([]);
    expect(await found('/tickets', 'ada', { status: 'pending' })).toHaveLength(1);
    expect(await found('/tickets', 'ada', { status: 'solved' })).toEqual([]);
  });

  it('treats symbols as plain text and refuses anything else', async () => {
    for (const text of ['.*', 'a.a', '((', '$ne']) expect(await found('/customers', text)).toEqual([]);
    expect((await get('/customers', { search: 'a' })).status).toBe(400);
    expect((await get('/cases', 'search[$ne]=aa')).status).toBe(400);
  });
});
