import { createHash } from 'node:crypto';
import { AIMessage } from '@langchain/core/messages';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claude } from '../config/claude.js';
import { env } from '../config/env.js';
import { FakeCarrierParcel } from '../controllers/integrations/carrier/fakeCarrier.js';
import { carrier } from '../controllers/integrations/carrier/index.js';
import { publishJob } from '../controllers/integrations/qstash/index.js';
import { checkShipment, checkShipmentPage } from '../controllers/services/delay.service.js';
import { investigateCase, queueInvestigations } from '../controllers/services/investigation.service.js';
import AgentRun from '../models/AgentRun.js';
import Customer from '../models/Customer.js';
import DelayCase from '../models/DelayCase.js';
import Incident from '../models/Incident.js';
import Order from '../models/Order.js';
import Shipment from '../models/Shipment.js';
import app from '../server.js';
import { useDatabase } from './helpers/useDatabase.js';

vi.mock('../controllers/integrations/qstash/index.js', () => ({ publishJob: vi.fn() }));

useDatabase();

const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const SNOW = { status: 'exception', description: 'Heavy snow, depot closed', location: 'Hull', etaDate: day(6) };
const DRAFT = 'Hi {firstName}, order {orderNumber} is late because of snow. It is now due on {newEta}. Sorry. Reply if you need help.';

const usage_metadata = { input_tokens: 1000, output_tokens: 100, total_tokens: 1100 };
const answer = (value, stop_reason = 'end_turn') =>
  new AIMessage({ content: typeof value === 'string' ? value : JSON.stringify(value), usage_metadata, response_metadata: { stop_reason } });
const askFor = (...names) =>
  new AIMessage({ content: '', tool_calls: names.map((name, i) => ({ name, args: {}, id: `t${i}` })), usage_metadata, response_metadata: { stop_reason: 'tool_use' } });
const finding = (values) => answer({ cause: 'weather', evidence: ['E1'], summary: 'Snow closed the Hull depot.', ...values });

const reply = (...replies) => replies.forEach((r) => (r instanceof Error ? invoke.mockRejectedValueOnce(r) : invoke.mockResolvedValueOnce(r)));
const sentText = () => JSON.stringify(invoke.mock.calls.map(([messages]) => messages));

let invoke;
beforeEach(() => {
  vi.clearAllMocks();
  invoke = vi.spyOn(claude, 'invoke').mockImplementation(async () => {
    throw new Error('Unexpected call to Claude');
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(['agent_checkpoints', 'agent_checkpoint_writes'].map((c) => mongoose.connection.collection(c).deleteMany({})));
});

async function lateParcel({ number = 1, customer = {}, scan = SNOW } = {}) {
  const trackingNumber = `TRACK${number}`;
  const owner = await Customer.create({ firstName: 'Adaeze', lastName: 'Secretname', email: `person${number}@example.org`, ...customer });
  const order = await Order.create({ orderNumber: `ORDER-${number}`, customer: owner, totalPence: 1000, placedAt: new Date(), items: [{ name: 'Scarf', quantity: 1, unitPricePence: 1000 }] });
  await FakeCarrierParcel.create({ trackingNumber, status: 'in_transit', etaDate: day(3), events: [] });
  const shipment = await Shipment.create({ order, carrier: carrier.name, trackingNumber, promisedDate: day(3), etaDate: day(3), etaVersion: 1 });
  await carrier.addScan(trackingNumber, { status: 'in_transit', ...scan });
  await checkShipment(shipment._id);
  return { trackingNumber, shipment, id: (await DelayCase.findOne({ shipment }))._id.toString() };
}
const load = (id) => DelayCase.findById(id).lean();

describe('a normal run', () => {
  it('investigates with tools, then drafts a message with our own facts filled in', async () => {
    const { id } = await lateParcel();
    reply(askFor('get_tracking_events', 'get_order_details', 'get_similar_delays'), finding(), answer({ message: DRAFT }));

    expect(await investigateCase(id)).toBe('investigated');

    const saved = await load(id);
    expect(saved).toMatchObject({ stage: 'investigated', cause: 'weather', causeLocation: 'Hull', investigation: { source: 'claude', summary: 'Snow closed the Hull depot.' } });
    expect(saved.draft).toMatchObject({ language: 'en', source: 'claude', etaVersion: 2 });
    expect(saved.draft.text).toMatch(/^Hi Adaeze, order ORDER-1 is late because of snow\. It is now due on \w+day \d+ \w+\./);

    const run = await AgentRun.findOne().lean();
    expect(run).toMatchObject({ status: 'completed', inputTokens: 3000, outputTokens: 300, error: null });
    expect(run.costUsd).toBeCloseTo(0.018);
    expect(await mongoose.connection.collection('agent_checkpoints').countDocuments()).toBe(0);
  });

  it('never sends Claude personal details, order numbers or tracking numbers', async () => {
    const { id } = await lateParcel();
    reply(askFor('get_tracking_events', 'get_order_details', 'get_similar_delays'), finding(), answer({ message: DRAFT }));
    await investigateCase(id);

    expect(sentText()).toContain('Heavy snow');
    expect(sentText()).toContain('Scarf');
    expect(sentText()).not.toMatch(/Adaeze|Secretname|example\.org|ORDER-1|TRACK1/);
  });

  it('writes in the customer’s language, with an English version for staff', async () => {
    const { id } = await lateParcel({ customer: { language: 'fr' } });
    reply(finding(), answer({ message: 'Bonjour {firstName}, la commande {orderNumber} arrivera le {newEta}.', english: DRAFT }));
    await investigateCase(id);

    const { draft } = await load(id);
    expect(draft.language).toBe('fr');
    expect(draft.text).toMatch(/^Bonjour Adaeze, la commande ORDER-1 arrivera le \p{L}+ \d+ \p{L}+\.$/u);
    expect(draft.english).toMatch(/^Hi Adaeze/);
  });

  it('drafts nothing for a customer who opted out', async () => {
    const { id } = await lateParcel({ customer: { acceptsUpdates: false } });
    reply(finding());
    await investigateCase(id);

    expect(await load(id)).toMatchObject({ stage: 'investigated', cause: 'weather' });
    expect((await load(id)).draft).toBeUndefined();
  });
});

describe('when Claude is wrong or unavailable', () => {
  it('marks a cause without evidence as unknown, and keeps it out of the message', async () => {
    const { id } = await lateParcel({ scan: { description: 'In transit', location: 'Hull', etaDate: day(6) } });
    reply(finding({ evidence: ['E99'] }), answer({ message: DRAFT }), answer({ message: DRAFT }));
    await investigateCase(id);

    const saved = await load(id);
    expect(saved.cause).toBe('unknown');
    expect(saved.draft).toMatchObject({ source: 'template' });
    expect(saved.draft.text).not.toMatch(/snow/i);
  });

  it('gives a rejected draft one more try', async () => {
    const { id } = await lateParcel();
    reply(finding(), answer({ message: `${DRAFT} We will refund you.` }), answer({ message: DRAFT }));
    await investigateCase(id);

    expect((await load(id)).draft.source).toBe('claude');
    expect(sentText()).toContain('mentions a refund');
  });

  it.each([
    ['an outage', new Error('overloaded')],
    ['a refusal', answer('', 'refusal')],
    ['a cut-off answer', answer('{"cause":', 'max_tokens')],
    ['a badly formed answer', answer('Sure! It was the snow.')],
  ])('uses the carrier’s wording and the backup template after %s', async (name, bad) => {
    const { id } = await lateParcel();
    reply(bad);
    await investigateCase(id);

    const saved = await load(id);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(saved).toMatchObject({ stage: 'investigated', cause: 'weather', investigation: { source: 'rules' }, draft: { source: 'template' } });
    expect(saved.draft.text).toContain('Hi Adaeze, your order ORDER-1 is running late. The carrier now expects');
    expect((await AgentRun.findOne()).error).toBeTruthy();
  });

  it('stops a run that keeps asking for records', async () => {
    const { id } = await lateParcel();
    invoke.mockImplementation(async () => askFor('get_tracking_events', 'delete_everything'));
    await investigateCase(id);

    expect(invoke).toHaveBeenCalledTimes(5);
    expect((await load(id)).draft.source).toBe('template');
  });
});

describe('repeats, crashes and changes', () => {
  it('runs once when the same job arrives several times', async () => {
    const { id } = await lateParcel();
    reply(finding(), answer({ message: DRAFT }));
    const results = await Promise.all([1, 2, 3].map(() => investigateCase(id)));

    expect(results.filter((r) => r === 'investigated')).toHaveLength(1);
    expect(await investigateCase(id)).toBe('not_needed');
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(await AgentRun.countDocuments()).toBe(1);
  });

  it('continues after a crash without paying for the investigation again', async () => {
    const { id } = await lateParcel();
    reply(finding(), answer({ message: DRAFT }));
    vi.spyOn(Customer, 'findById').mockImplementationOnce(() => {
      throw new Error('database went away');
    });

    await expect(investigateCase(id)).rejects.toThrow('database went away');
    expect((await AgentRun.findOne()).status).toBe('failed');

    expect(await investigateCase(id)).toBe('investigated');
    expect(invoke).toHaveBeenCalledTimes(2);
    expect((await AgentRun.findOne()).inputTokens).toBe(2000);
  });

  it('takes over a run that was cut off, but not one still going', async () => {
    const { id } = await lateParcel();
    const { factsKey } = await load(id);
    await DelayCase.updateOne({ _id: id }, { stage: 'investigating' });
    const run = await AgentRun.create({ delayCase: id, threadId: `${id}:${factsKey}`, status: 'running', leaseUntil: new Date(Date.now() + 60_000) });
    expect(await investigateCase(id)).toBe('already_running');

    await AgentRun.updateOne({ _id: run._id }, { leaseUntil: new Date(0) });
    reply(finding(), answer({ message: DRAFT }));
    expect(await investigateCase(id)).toBe('investigated');
  });

  it('stops paying for Claude after three failed attempts', async () => {
    const { id } = await lateParcel();
    const { factsKey } = await load(id);
    await AgentRun.create({ delayCase: id, threadId: `${id}:${factsKey}`, status: 'failed', attempts: 3 });

    expect(await investigateCase(id)).toBe('investigated');
    expect(invoke).not.toHaveBeenCalled();
    expect((await load(id)).draft.source).toBe('template');
  });

  it('throws away a result if the parcel changed during the run', async () => {
    const { id, trackingNumber, shipment } = await lateParcel();
    reply(finding());
    invoke.mockImplementationOnce(async () => {
      await carrier.addScan(trackingNumber, { ...SNOW, etaDate: day(9) });
      await checkShipment(shipment._id);
      return answer({ message: DRAFT });
    });

    expect(await investigateCase(id)).toBe('out_of_date');
    expect(await load(id)).toMatchObject({ stage: 'detected' });
    expect(publishJob).toHaveBeenLastCalledWith('investigate-case', { caseId: id }, expect.anything());
  });

  it('looks again when the ETA slips after drafting, but not after an ordinary scan', async () => {
    const { id, trackingNumber, shipment } = await lateParcel();
    reply(finding(), answer({ message: DRAFT }));
    await investigateCase(id);

    await carrier.addScan(trackingNumber, { status: 'in_transit', description: 'Arrived at depot', location: 'York' });
    await checkShipment(shipment._id);
    expect((await load(id)).stage).toBe('investigated');

    await carrier.addScan(trackingNumber, { ...SNOW, etaDate: day(9) });
    await checkShipment(shipment._id);
    expect((await load(id)).stage).toBe('detected');
  });

  it('leaves a case alone once staff have it', async () => {
    const { id } = await lateParcel();
    await DelayCase.updateOne({ _id: id }, { stage: 'with_staff' });
    expect(await investigateCase(id)).toBe('not_needed');
  });
});

describe('shared incidents', () => {
  it('investigates once, then reuses the cause for the other parcels', async () => {
    for (let number = 1; number <= 5; number += 1) await lateParcel({ number });
    await checkShipmentPage();
    expect(publishJob).toHaveBeenCalledTimes(1); // only the first case
    const [, { caseId }] = publishJob.mock.calls[0];

    invoke.mockImplementation(async (messages, { tools }) => (tools ? finding() : answer({ message: DRAFT })));
    await investigateCase(caseId);
    expect((await Incident.findOne()).summary).toBe('Snow closed the Hull depot.');
    expect(publishJob).toHaveBeenCalledTimes(5); // the other four followed

    for (const [, body] of publishJob.mock.calls.slice(1)) await investigateCase(body.caseId);
    expect(invoke.mock.calls.filter(([, { tools }]) => tools)).toHaveLength(1);
    expect(await DelayCase.countDocuments({ stage: 'investigated', 'investigation.source': 'incident' })).toBe(4);
    const texts = (await DelayCase.find().lean()).map((c) => c.draft.text);
    expect(new Set(texts).size).toBe(5); // each names its own order
  });

  it('separates a parcel that has a different problem', async () => {
    const { id, trackingNumber, shipment } = await lateParcel();
    const incident = await Incident.create({ carrier: carrier.name, location: 'Hull', cause: 'weather', summary: 'Snow.' });
    await DelayCase.updateOne({ _id: id }, { incident });
    await carrier.addScan(trackingNumber, { status: 'exception', description: 'Parcel damaged', location: 'Hull' });
    await checkShipment(shipment._id);
    const template = 'Hi {firstName}, order {orderNumber} is late. It is now due on {newEta}. Sorry. We are looking into it.';
    reply(finding({ cause: 'lost_or_damaged', evidence: ['E2'], summary: 'Damaged.' }), answer({ message: template }));
    await investigateCase(id);

    expect(await load(id)).toMatchObject({ cause: 'lost_or_damaged', stage: 'investigated' });
    expect((await load(id)).incident).toBeUndefined();
    expect((await Incident.findOne()).status).toBe('closed');
  });
});

describe('the job route', () => {
  const run = (payload, key = env.QSTASH_CURRENT_SIGNING_KEY) => {
    const body = JSON.stringify(payload);
    const url = '/api/jobs/investigate-case';
    const signature = jwt.sign({ body: createHash('sha256').update(body).digest('base64url') }, key, { issuer: 'Upstash', subject: `${env.SERVER_URL}${url}`, expiresIn: 300 });
    return request(app).post(url).set('upstash-signature', signature).send(body);
  };

  it('accepts only signed, valid requests', async () => {
    const { id } = await lateParcel();
    reply(finding(), answer({ message: DRAFT }));

    expect((await run({ caseId: id }, 'some-other-key')).status).toBe(401);
    expect((await run({ caseId: 'x' })).status).toBe(400);
    expect((await run({ caseId: id })).body).toEqual({ result: 'investigated', nextStep: 'awaiting_approval' });
  });

  it('does not fail the caller when queueing fails', async () => {
    const { id } = await lateParcel();
    publishJob.mockRejectedValueOnce(new Error('QStash is down'));
    await expect(queueInvestigations({ _id: id })).resolves.toBeUndefined();
  });
});

describe('the request to Claude', () => {
  it('names the model and effort, and leaves out settings Opus 5.6 rejects', async () => {
    invoke.mockRestore();
    const fetchMock = vi.fn(async () =>
      Response.json({ id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [{ type: 'text', text: '{}' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { id } = await lateParcel();
    await investigateCase(id);
    vi.unstubAllGlobals();

    const [url, { body }] = fetchMock.mock.calls[0];
    const sent = JSON.parse(body);
    expect(String(url)).toContain('https://api.anthropic.com/v1/messages');
    expect(sent).toMatchObject({ model: 'claude-opus-5-6', output_config: { effort: 'medium', format: { type: 'json_schema' } } });
    for (const key of ['temperature', 'top_p', 'top_k', 'tool_choice', 'thinking']) expect(sent[key], key).toBeUndefined();
    expect(sent.tools).toHaveLength(3);
  });
});
