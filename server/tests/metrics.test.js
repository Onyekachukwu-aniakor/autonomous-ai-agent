import mongoose from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSessionToken } from '../controllers/services/auth.service.js';
import AgentRun from '../models/AgentRun.js';
import Alert from '../models/Alert.js';
import Approval from '../models/Approval.js';
import DelayCase from '../models/DelayCase.js';
import JobRun from '../models/JobRun.js';
import Outbox from '../models/Outbox.js';
import Settings from '../models/Settings.js';
import Ticket from '../models/Ticket.js';
import User from '../models/User.js';
import app from '../server.js';
import { useDatabase } from './helpers/useDatabase.js';

useDatabase();

const id = () => new mongoose.Types.ObjectId();
const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(Date.now() - days * DAY);
let get;

beforeEach(async () => {
  const user = await User.create({ name: 'Sam', email: 'sam@example.com', passwordHash: 'unused' });
  get = (path) => request(app).get(`/api/metrics${path}`).set('Cookie', `session=${createSessionToken(user)}`);
});

const addCase = (values) =>
  DelayCase.create({ shipment: id(), order: id(), customer: id(), delayReason: 'late_eta', ...values });
const addApproval = (values) =>
  Approval.create({ delayCase: id(), agentRun: id(), reasons: ['pilot'], draft: 'Hi', factsKey: 'f', etaVersion: 1, decidedAt: new Date(), ...values });

describe('results', () => {
  it('are all zero before anything has happened', async () => {
    const { status, body } = await get('');
    expect(status).toBe(200);
    expect(body).toEqual({
      cases: { toldFirst: 0, contactedFirst: 0, neverTold: 0, waiting: 0, notNeeded: 0 },
      decisions: { unchanged: 0, edited: 0, rejected: 0 },
      allDecisions: { unchanged: 0, edited: 0, rejected: 0 },
      messages: 0,
      automatic: 0,
      agent: { runs: 0, costUsd: 0, backup: 0, failed: 0, cases: 0 },
    });
  });

  it('put each late customer in one group', async () => {
    await Promise.all([
      addCase({ firstNotifiedAt: ago(2) }),
      addCase({ firstNotifiedAt: ago(2), customerContactedAt: ago(1) }),
      addCase({ firstNotifiedAt: ago(1), customerContactedAt: ago(2) }),
      addCase({ customerContactedAt: ago(1) }),
      addCase({}),
      addCase({ status: 'closed', closedReason: 'delivered_before_contact' }),
      addCase({ status: 'closed', closedReason: 'cancelled' }),
      addCase({ status: 'closed', closedReason: 'returned', firstNotifiedAt: ago(1) }),
    ]);
    expect((await get('')).body.cases).toEqual({ toldFirst: 3, contactedFirst: 2, neverTold: 1, waiting: 1, notNeeded: 1 });
  });

  it('count decisions, and all of them for the £150 review', async () => {
    await Promise.all([
      addApproval({ status: 'approved' }),
      addApproval({ status: 'approved', decidedAt: ago(60) }),
      addApproval({ status: 'approved', editedText: 'Hello' }),
      addApproval({ status: 'rejected' }),
      addApproval({ status: 'withdrawn', decidedAt: undefined }),
      addApproval({ status: 'pending', decidedAt: undefined }),
    ]);
    const { body } = await get('?days=30');
    expect(body.decisions).toEqual({ unchanged: 1, edited: 1, rejected: 1 });
    expect(body.allDecisions).toEqual({ unchanged: 2, edited: 1, rejected: 1 });
  });

  it('add up what the agent did and cost', async () => {
    const delayCase = id();
    await AgentRun.create([
      { delayCase, threadId: 'a', status: 'completed', costUsd: 0.02, error: null },
      { delayCase, threadId: 'b', status: 'completed', costUsd: 0.03, error: 'Claude was down' },
      { delayCase: id(), threadId: 'c', status: 'failed', error: 'Crash' },
      { delayCase: id(), threadId: 'd', status: 'completed', costUsd: 1, createdAt: ago(60) },
    ]);
    const sent = { delayCase, action: 'public_reply', messageType: 'delay_update', payload: {} };
    await Outbox.create([
      { ...sent, idempotencyKey: '1', status: 'sent', sentAt: new Date() },
      { ...sent, idempotencyKey: '2', status: 'cancelled' },
    ]);
    const { body } = await get('?days=30');
    expect(body.agent).toEqual({ runs: 3, costUsd: expect.closeTo(0.05), backup: 1, failed: 1, cases: 2 });
    expect(body.messages).toBe(1);
  });

  it('refuse a period that makes no sense', async () => {
    for (const query of ['?days=0', '?days=x', '?day=3', '?days[$gt]=1']) expect((await get(query)).status).toBe(400);
  });
});

describe('what is waiting', () => {
  it('counts approvals, tickets and problems', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await JobRun.create({ _id: 'check-shipments', lastFinishedAt: new Date() });
    await Promise.all([addApproval({}), addApproval({ status: 'approved' })]);
    await Ticket.create(['open', 'pending'].map((status) => ({ externalId: status, requester: { email: 'a@example.com' }, subject: 'Hi', status })));
    await Alert.create({ type: 'email_down', key: 'email_down', message: 'Down' });
    await Settings.load();
    await Settings.updateOne({}, { offSwitch: true });
    expect((await get('/waiting')).body).toEqual({ approvals: 1, tickets: 1, problems: 1, offSwitch: true, emailMode: 'fake' });
  });
});
