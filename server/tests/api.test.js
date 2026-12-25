import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSessionToken } from '../controllers/services/auth.service.js';
import AgentRun from '../models/AgentRun.js';
import Approval from '../models/Approval.js';
import DelayCase from '../models/DelayCase.js';
import Incident from '../models/Incident.js';
import Outbox from '../models/Outbox.js';
import Settings from '../models/Settings.js';
import Shipment from '../models/Shipment.js';
import User from '../models/User.js';
import { seedDatabase } from '../scripts/seedDatabase.js';
import app from '../server.js';
import { useDatabase } from './helpers/useDatabase.js';

vi.mock('../controllers/integrations/qstash/index.js', () => ({ publishJob: vi.fn() }));

useDatabase();

const MISSING = 'a'.repeat(24);
let agent, admin, cases, incident, approval;

// Skips the slow password hashing, which auth.test.js covers.
async function signIn(role) {
  const user = await User.create({ name: role, email: `${role}@example.com`, role, passwordHash: 'unused' });
  const token = createSessionToken(user);
  const call = (method, path, body) =>
    request(app)[method](`/api${path}`).set('Cookie', `session=${token}`).send(body);
  return { user, get: (p) => call('get', p), post: (p, b) => call('post', p, b), patch: (p, b) => call('patch', p, b) };
}

beforeEach(async () => {
  await seedDatabase();
  [agent, admin] = await Promise.all([signIn('agent'), signIn('admin')]);

  incident = await Incident.create({ carrier: 'fake-carrier', location: 'Birmingham', cause: 'weather' });
  const shipments = await Shipment.find().sort({ trackingNumber: 1 }).limit(3).populate('order');
  cases = await DelayCase.create(
    shipments.map((shipment, i) => ({
      shipment: shipment._id,
      order: shipment.order._id,
      customer: shipment.order.customer,
      delayReason: 'late_eta',
      cause: i === 0 ? 'customs_hold' : 'weather',
      incident: i === 0 ? undefined : incident._id,
      status: i === 2 ? 'closed' : 'open',
      stage: i === 0 ? 'awaiting_approval' : 'detected',
      factsKey: 'facts',
    })),
  );
  const run = await AgentRun.create({ delayCase: cases[0]._id, threadId: 't1' });
  approval = await Approval.create({
    delayCase: cases[0]._id,
    agentRun: run._id,
    reasons: ['pilot'],
    draft: `Hi Amelia, your order ${shipments[0].order.orderNumber} is late.`,
    factsKey: 'facts',
    etaVersion: 0,
  });
});

describe('access', () => {
  it.each([
    ['get', '/cases'],
    ['get', `/cases/${MISSING}`],
    ['post', `/cases/${MISSING}/take-over`],
    ['get', '/approvals'],
    ['post', `/approvals/${MISSING}/decision`],
    ['get', '/alerts'],
    ['post', `/alerts/${MISSING}/resolve`],
    ['get', '/incidents'],
    ['get', `/incidents/${MISSING}`],
    ['get', '/metrics'],
    ['get', '/metrics/waiting'],
    ['get', '/settings'],
    ['patch', '/settings'],
    ['post', '/orders'],
    ['get', '/users'],
    ['post', '/users'],
    ['patch', `/users/${MISSING}`],
  ])('%s %s needs a login', async (method, path) => {
    expect((await request(app)[method](`/api${path}`)).status).toBe(401);
  });

  it('answers 400 for a bad ID and 404 for an unknown one', async () => {
    for (const path of ['/cases', '/incidents']) {
      expect((await agent.get(`${path}/not-an-id`)).status).toBe(400);
      expect((await agent.get(`${path}/${MISSING}`)).status).toBe(404);
    }
    const decision = { decision: 'rejected' };
    expect((await agent.post(`/approvals/${MISSING}/decision`, decision)).status).toBe(404);
  });
});

describe('cases', () => {
  it('lists cases with their customer, order and parcel, and is never cached', async () => {
    const res = await agent.get('/cases');

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.body).toMatchObject({ page: 1, limit: 20, total: 3 });
    expect(res.body.items[0].customer.firstName).toBeTruthy();
    expect(res.body.items[0].order.orderNumber).toMatch(/^DEMO-/);
    expect(res.body.items[0].shipment.trackingNumber).toMatch(/^FAKE/);
  });

  it('filters', async () => {
    expect((await agent.get('/cases?status=open&cause=weather')).body.total).toBe(1);
    expect((await agent.get('/cases?status=lost')).status).toBe(400);
    expect((await agent.get('/cases?status[$ne]=open')).status).toBe(400);
    expect((await agent.get('/cases?stauts=open')).status).toBe(400); // misspelled
  });

  it('pages through every case once', async () => {
    const pages = await Promise.all([1, 2, 3, 4].map((p) => agent.get(`/cases?limit=1&page=${p}`)));
    const ids = pages.flatMap((r) => r.body.items.map((c) => c._id));

    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
    expect((await agent.get('/cases?limit=1000')).status).toBe(400);
  });

  it('shows one case with its history', async () => {
    await Outbox.create({ delayCase: cases[0]._id, action: 'private_note', idempotencyKey: 'k', payload: { body: 'Hi' } });

    const { body } = await agent.get(`/cases/${cases[0]._id}`);

    expect(body.case.customer.email).toMatch(/@example\.com$/);
    expect(body.case.shipment.events.length).toBeGreaterThan(0);
    expect([body.approvals.length, body.runs.length, body.actions.length]).toEqual([1, 1, 1]);
  });
});

describe('taking over a case', () => {
  const takeOver = (id) => agent.post(`/cases/${id}/take-over`);

  it('stops the agent and withdraws its waiting message', async () => {
    const { status, body } = await takeOver(cases[0]._id);
    expect(status).toBe(200);
    expect(body.case.stage).toBe('with_staff');
    expect(body.approvals[0].status).toBe('withdrawn');
    expect((await takeOver(cases[0]._id)).status).toBe(200);
  });

  it('is refused for a closed or unknown case', async () => {
    expect((await takeOver(cases[2]._id)).status).toBe(409);
    expect((await takeOver(MISSING)).status).toBe(404);
  });
});

describe('incidents', () => {
  it('lists incidents and shows the cases in one', async () => {
    expect((await agent.get('/incidents?status=open')).body.total).toBe(1);

    const { body } = await agent.get(`/incidents/${incident._id}`);
    expect(body.incident.location).toBe('Birmingham');
    expect(body.cases.total).toBe(2);
  });
});

describe('approvals', () => {
  const decide = (body, by = agent) => by.post(`/approvals/${approval._id}/decision`, body);

  it('lists waiting approvals until they are decided', async () => {
    const before = await agent.get('/approvals');
    expect(before.body.items[0].delayCase.order.orderNumber).toMatch(/^DEMO-/);

    const res = await decide({ decision: 'approved', editedText: ` ${approval.draft} ` });

    expect(res.status).toBe(200);
    expect(res.body.approval).toMatchObject({ status: 'approved', decidedBy: agent.user.id });
    expect(res.body.approval.editedText).toBeUndefined(); // same words, so not an edit
    expect((await agent.get('/approvals')).body.total).toBe(0);

    const decided = (await agent.get('/approvals?status=approved')).body.items[0];
    expect(decided.decidedBy).toEqual({ _id: agent.user.id, name: 'agent' });
  });

  it('hands the case to staff after a rejection', async () => {
    await decide({ decision: 'rejected' });
    expect((await DelayCase.findById(cases[0]._id)).stage).toBe('with_staff');
  });

  it('puts an approved message in the outbox', async () => {
    await decide({ decision: 'approved' });
    expect((await DelayCase.findById(cases[0]._id)).stage).toBe('ready_to_send');
    expect(await Outbox.findOne({ action: 'public_reply' })).toMatchObject({ status: 'pending', payload: { text: approval.draft } });
  });

  it('refuses a decision about a case that has moved on', async () => {
    await DelayCase.updateOne({ _id: cases[0]._id }, { factsKey: 'newer' });
    expect((await decide({ decision: 'approved' })).status).toBe(409);
    expect((await Approval.findById(approval._id)).status).toBe('withdrawn');
  });

  it('keeps edited text and the original draft', async () => {
    const editedText = `${approval.draft} Sorry!`;
    const res = await decide({ decision: 'approved', editedText });

    expect(res.body.approval).toMatchObject({ draft: approval.draft, editedText });
    expect((await decide({ decision: 'approved' })).status).toBe(409);
  });

  it('explains why an edited message cannot be sent', async () => {
    const res = await decide({ decision: 'approved', editedText: 'We will refund you' });
    expect(res.status).toBe(400);
    expect(res.body.details).toHaveLength(2); // no order number, and a refund
  });

  it('accepts only one of several simultaneous decisions', async () => {
    const results = await Promise.all([
      decide({ decision: 'approved' }),
      decide({ decision: 'rejected' }, admin),
      decide({ decision: 'approved' }, admin),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  });

  it('rejects unclear decisions', async () => {
    for (const body of [{}, { decision: 'maybe' }, { decision: 'approved', editedText: ' ' }, { decision: 'rejected', editedText: 'x' }]) {
      expect((await decide(body)).status).toBe(400);
    }
    expect((await Approval.findById(approval._id)).status).toBe('pending');
  });
});

describe('alerts', () => {
  it('lists open alerts, and lets staff resolve one', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { items } = (await agent.get('/alerts')).body; // the sample data has never been checked
    expect(items).toMatchObject([{ type: 'schedule_stopped', status: 'open' }]);

    const resolve = () => agent.post(`/alerts/${items[0]._id}/resolve`);
    expect((await resolve()).body.alert).toMatchObject({ status: 'resolved', resolvedBy: agent.user.id });
    expect((await resolve()).status).toBe(409);
    expect((await agent.post(`/alerts/${MISSING}/resolve`)).status).toBe(404);
  });
});

describe('settings', () => {
  it('lets agents read but not change them', async () => {
    expect((await agent.get('/settings')).body.settings.highValuePence).toBe(5000);
    expect((await agent.patch('/settings', { offSwitch: true })).status).toBe(403);
    expect((await Settings.load()).offSwitch).toBe(false);
  });

  it('lets an admin change one setting and records who did', async () => {
    const res = await admin.patch('/settings', { highValuePence: 15000 });

    expect(res.body.settings).toMatchObject({ highValuePence: 15000, silentParcelHours: 48, updatedBy: admin.user.id });
  });

  it('keeps simultaneous changes to different settings', async () => {
    await Promise.all([admin.patch('/settings', { offSwitch: true }), admin.patch('/settings', { silentParcelHours: 24 })]);

    expect(await Settings.load()).toMatchObject({ offSwitch: true, silentParcelHours: 24 });
  });

  it('rejects unsafe or unknown values', async () => {
    const bad = [{}, { highValuePence: 49.99 }, { highValuePence: -1 }, { quietHoursStart: '9pm' }, { offSwitch: 'yes' }, { ofSwitch: true }, { _id: 'x' }];
    for (const body of bad) expect((await admin.patch('/settings', body)).status).toBe(400);
  });
});
