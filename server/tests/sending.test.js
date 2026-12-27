import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../config/env.js';
import { carrier } from '../controllers/integrations/carrier/index.js';
import { FakeEmail } from '../controllers/integrations/email/fakeEmail.js';
import { publishJob } from '../controllers/integrations/qstash/index.js';
import { continueCases, decideApproval, decideNextStep } from '../controllers/services/approval.service.js';
import { checkShipment } from '../controllers/services/delay.service.js';
import { sendDueMessages } from '../controllers/services/outbox.service.js';
import Alert from '../models/Alert.js';
import Approval from '../models/Approval.js';
import Customer from '../models/Customer.js';
import DelayCase from '../models/DelayCase.js';
import JobRun from '../models/JobRun.js';
import Outbox from '../models/Outbox.js';
import Ticket from '../models/Ticket.js';
import app from '../server.js';
import { HOUR, STAFF, approve, customerWrites, day, deliver, emails, investigate, job, lateCase, load, message, send, setSettings, slip, words } from './helpers/lateCase.js';
import { useDatabase } from './helpers/useDatabase.js';

vi.mock('../controllers/integrations/qstash/index.js', () => ({ publishJob: vi.fn() }));

useDatabase();

beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  // Quiet hours that never apply, so these pass at any time of day.
  await setSettings({ pilotMode: false, quietHoursStart: '00:00', quietHoursEnd: '00:00' });
});
afterEach(() => vi.restoreAllMocks());

describe('a routine update', () => {
  it('is sent once, however often and however many times at once it is tried', async () => {
    const { id } = await lateCase();
    expect(await decideNextStep(id)).toBe('ready_to_send');
    expect(publishJob).toHaveBeenLastCalledWith('send-message', { messageId: (await message())._id.toString() }, expect.anything());

    const tries = await Promise.allSettled([1, 2, 3, 4].map(() => send()));
    expect(tries.filter((t) => t.value === 'sent')).toHaveLength(1);
    expect(await send()).toBe('not_due');
    await decideNextStep(id);
    await continueCases();

    expect(await emails()).toEqual([(await load(id)).draft.text]);
    const saved = await load(id);
    expect(saved).toMatchObject({ stage: 'notified', notifiedEtaVersion: 2, ticketStatus: 'pending' });
    expect(saved.firstNotifiedAt).toBeInstanceOf(Date);
    expect(saved.lockedUntil).toBeUndefined();

    const [ticket] = await Ticket.find().lean();
    expect(ticket).toMatchObject({ externalId: id, requester: { email: 'ada@example.org' } });
    expect(ticket.comments[0]).toMatchObject({ public: false, body: expect.stringContaining('Snow in Hull') });
  });

  it('is not repeated when the server stops between sending and saving', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    vi.spyOn(Outbox, 'updateOne').mockRejectedValueOnce(new Error('crash'));
    await expect(send()).rejects.toThrow('crash');
    expect((await message()).status).toBe('pending');

    expect(await send()).toBe('sent');
    expect(await emails()).toHaveLength(1);
    expect(await Ticket.countDocuments()).toBe(1);
  });

  it('is recorded as sent after a crash even if the parcel has changed since', async () => {
    const { id, shipment } = await lateCase();
    await decideNextStep(id);
    vi.spyOn(DelayCase, 'updateOne').mockImplementationOnce(vi.fn(DelayCase.updateOne.bind(DelayCase)));
    vi.spyOn(Outbox, 'updateOne').mockRejectedValueOnce(new Error('crash'));
    await expect(send()).rejects.toThrow('crash');
    await slip(9, shipment);

    expect(await send()).toBe('sent');
    expect((await load(id)).stage).toBe('detected'); // the new date still needs its own update
  });

  it('is followed by a second one only when the ETA slips again', async () => {
    const { id, shipment } = await lateCase();
    await decideNextStep(id);
    await send();

    await carrier.addScan('T1', { status: 'exception', description: 'Flooding', location: 'York', etaDate: day(6) });
    await checkShipment(shipment._id);
    expect((await load(id)).stage).toBe('notified'); // same date, so no news

    await slip(9, shipment);
    expect((await load(id)).stage).toBe('detected');
    await investigate(shipment);
    await decideNextStep(id);
    await send();
    expect(await emails()).toHaveLength(2);
    expect((await emails())[1]).toContain(words(day(9)));
    expect(await Ticket.countDocuments()).toBe(1);
  });
});

describe('the send gate, with live data', () => {
  it('asks the carrier again, and drops the message if the parcel has arrived', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    await deliver();

    expect(await send()).toBe('cancel');
    expect(await emails()).toEqual([]);
    expect(await load(id)).toMatchObject({ status: 'closed', closedReason: 'delivered_before_contact' });
  });

  it('sends a changed parcel back to the agent, and can then use the same ETA version again', async () => {
    const { id, shipment } = await lateCase();
    await decideNextStep(id);
    await carrier.addScan('T1', { status: 'exception', description: 'Severe flooding', location: 'York', etaDate: day(6) });
    expect(await send()).toBe('cancel');
    expect((await load(id)).stage).toBe('detected');
    expect(publishJob).toHaveBeenLastCalledWith('investigate-case', { caseId: id }, expect.anything());

    await investigate(shipment);
    expect(await decideNextStep(id)).toBe('ready_to_send');
    expect(await send()).toBe('sent');
    expect(await Outbox.countDocuments()).toBe(1);
  });

  it('holds messages while the off switch is on, then sends them', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    await setSettings({ offSwitch: true });
    expect(await send()).toBe('hold');
    vi.clearAllMocks();
    await sendDueMessages();
    expect(publishJob).not.toHaveBeenCalled();

    await setSettings({ offSwitch: false });
    await sendDueMessages();
    expect(publishJob).toHaveBeenCalledTimes(1);
    expect(await send()).toBe('sent');
  });

  it('waits for the end of quiet hours', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    const clock = (hours) => new Date(Date.now() + hours * HOUR).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' });
    await setSettings({ quietHoursStart: clock(-1), quietHoursEnd: clock(2) });

    expect(await send()).toBe('wait');
    const { sendAfter } = await message();
    expect(sendAfter - Date.now()).toBeGreaterThan(1.9 * HOUR);
    expect(publishJob).toHaveBeenLastCalledWith('send-message', expect.anything(), expect.objectContaining({ notBefore: sendAfter }));
    expect(await send()).toBe('not_due');
    expect(await emails()).toEqual([]);
  });

  it('hands over to staff if the customer has written first', async () => {
    const { id, shipment } = await lateCase();
    await decideNextStep(id);
    await send();
    await customerWrites((await load(id)).ticketId, 'Where is it?');
    await slip(9, shipment);
    await investigate(shipment);
    await decideNextStep(id);

    expect(await send()).toBe('cancel');
    expect((await load(id)).stage).toBe('with_staff');
    expect(await emails()).toHaveLength(1);
  });

  it('stops at the message limit', async () => {
    await setSettings({ maxMessagesPerDelivery: 1 });
    const { id, shipment } = await lateCase();
    await decideNextStep(id);
    await send();
    await slip(9, shipment);
    await investigate(shipment);

    expect(await decideNextStep(id)).toBe('limit_reached');
    expect((await load(id)).stage).toBe('notified');
    expect(await Outbox.countDocuments()).toBe(1);
  });

  it('sends nothing to a customer who opted out, even at the last moment', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    await Customer.updateOne({}, { acceptsUpdates: false });
    expect(await send()).toBe('cancel');
    expect(await decideNextStep(id)).toBe('nothing_to_send');
    expect(await Ticket.countDocuments()).toBe(0);
  });
});

describe('approvals', () => {
  it('asks staff first during the pilot, with no holding message, and sends once approved', async () => {
    await setSettings({ pilotMode: true });
    const { id } = await lateCase();
    expect(await decideNextStep(id)).toBe('awaiting_approval');
    await continueCases();
    expect(await Outbox.countDocuments()).toBe(0);
    expect(await Approval.find().lean()).toMatchObject([{ reasons: ['pilot'], status: 'pending', language: 'en' }]);

    await approve();
    expect((await load(id)).stage).toBe('ready_to_send');
    expect(await send()).toBe('sent');
  });

  it('sends the text staff wrote, but refuses wrong dates and refunds', async () => {
    const { id } = await lateCase({ totalPence: 5000 });
    await decideNextStep(id);
    await expect(approve({ editedText: 'Hi Ada, O1 is due on 1 January 2001.' })).rejects.toMatchObject({ status: 400, details: expect.any(Array) });
    await expect(approve({ editedText: `O1 is due on ${words(day(6))}. We will refund you.` })).rejects.toMatchObject({ status: 400 });
    expect((await Approval.findOne()).status).toBe('pending');

    const editedText = `Hello Ada, O1 is due on ${words(day(6))}. Very sorry.`;
    await approve({ editedText });
    expect(await send()).toBe('sent');
    expect(await emails()).toEqual([editedText]);
  });

  it('shows and sends English until the language has been checked', async () => {
    const { id } = await lateCase({ totalPence: 9000, customer: { language: 'fr' }, language: 'fr' });
    await decideNextStep(id);
    expect(await Approval.findOne()).toMatchObject({ language: 'en', draft: expect.stringMatching(/^Hi Ada/) });
    await approve();
    await send();
    expect((await emails())[0]).toMatch(/^Hi Ada/);
  });

  it('uses a checked language, with English beside it for staff', async () => {
    await setSettings({ checkedLanguages: ['fr'] });
    const { id } = await lateCase({ totalPence: 9000, customer: { language: 'fr' }, language: 'fr' });
    await decideNextStep(id);
    expect(await Approval.findOne()).toMatchObject({ language: 'fr', draft: expect.stringMatching(/^Bonjour/), english: expect.stringMatching(/^Hi Ada/) });
    expect((await message('holding')).payload.text).toMatch(/^Bonjour/);
    await approve();
    await send();
    expect((await emails())[0]).toMatch(/^Bonjour/);
  });

  it.each([
    ['in French once checked', ['fr'], 'fr', 'Votre commande : O1'],
    ['in Igbo once checked', ['ig'], 'ig', 'Ngwaahịa ị zụrụ: O1'],
    ['in Hausa once checked', ['ha'], 'ha', 'Odarku: O1'],
    ['in Yoruba once checked', ['yo'], 'yo', 'Ọjà tí ẹ rà: O1'],
    ['in English before then', [], 'ig', 'Your order O1'],
  ])('has a subject %s', async (name, checkedLanguages, language, subject) => {
    await setSettings({ checkedLanguages });
    const { id } = await lateCase({ customer: { language }, language });
    await decideNextStep(id);
    await send();
    expect(await FakeEmail.findOne()).toMatchObject({ subject });
  });

  it('withdraws the approval when the parcel changes', async () => {
    const { id, shipment } = await lateCase({ totalPence: 9000 });
    await decideNextStep(id);
    const { _id } = await Approval.findOne();
    await slip(9, shipment);

    expect((await Approval.findById(_id)).status).toBe('withdrawn');
    await expect(decideApproval(_id, { decision: 'approved' }, STAFF)).rejects.toMatchObject({ status: 409 });
    await investigate(shipment);
    await decideNextStep(id);
    expect(await Approval.countDocuments({ status: 'pending' })).toBe(1);
  });

  it('hands the case to staff after a rejection, and sends nothing', async () => {
    const { id } = await lateCase({ totalPence: 9000 });
    await decideNextStep(id);
    await decideApproval((await Approval.findOne())._id, { decision: 'rejected' }, STAFF);
    await Outbox.updateMany({}, { sendAfter: new Date(0) });
    expect(await send('holding')).toBe('cancel');
    expect((await load(id)).stage).toBe('with_staff');
    expect(await emails()).toEqual([]);
  });

  it('stays open when the same job runs several times at once', async () => {
    await setSettings({ pilotMode: true });
    const { id } = await lateCase();
    await Promise.all(Array.from({ length: 6 }, () => decideNextStep(id)));
    expect((await load(id)).stage).toBe('awaiting_approval');
    expect(await Approval.countDocuments({ delayCase: id, status: 'pending' })).toBe(1);
  });

  it('is asked for again by the 30-minute check if a case waits for one that was withdrawn', async () => {
    await setSettings({ pilotMode: true });
    const { id } = await lateCase();
    await decideNextStep(id);
    await Approval.updateMany({}, { status: 'withdrawn' });
    await continueCases();
    expect((await load(id)).stage).toBe('awaiting_approval');
    expect(await Approval.countDocuments({ delayCase: id, status: 'pending' })).toBe(1);
  });

  it('finishes an approval that was cut off halfway', async () => {
    const { id } = await lateCase({ totalPence: 9000 });
    await decideNextStep(id);
    await Approval.updateOne({}, { status: 'approved' });
    await continueCases();
    expect((await load(id)).stage).toBe('ready_to_send');
    expect(await send()).toBe('sent');
  });
});

describe('the holding message', () => {
  const waitAnHour = () => Outbox.updateMany({ messageType: 'holding' }, { sendAfter: new Date(Date.now() - 1000) });

  it('goes after an hour without an answer, and the approval stays open', async () => {
    const { id } = await lateCase({ cause: 'unknown' });
    await decideNextStep(id);
    const { sendAfter } = await message('holding');
    expect(Math.round((sendAfter - Date.now()) / 60_000)).toBe(60);
    expect(await send('holding')).toBe('not_due');

    await waitAnHour();
    expect(await send('holding')).toBe('sent');
    expect((await emails())[0]).toContain("we're looking into it");
    expect((await load(id)).stage).toBe('awaiting_approval');

    await approve();
    expect(await send()).toBe('sent');
    expect(await emails()).toHaveLength(2);
  });

  it('is cancelled if staff answered in time', async () => {
    const { id } = await lateCase({ totalPence: 9000 });
    await decideNextStep(id);
    await approve();
    await waitAnHour();
    expect(await send('holding')).toBe('cancel');
  });

  it('does not lead to a "running late" message once the parcel has arrived', async () => {
    const { id, shipment } = await lateCase({ totalPence: 9000 });
    await decideNextStep(id);
    await waitAnHour();
    await send('holding');
    const { _id } = await Approval.findOne();
    await deliver();
    await checkShipment(shipment._id);

    await expect(decideApproval(_id, { decision: 'approved' }, STAFF)).rejects.toMatchObject({ status: 409 });
    expect(await load(id)).toMatchObject({ status: 'open', stage: 'notified' }); // open for the final message
    expect(await emails()).toHaveLength(1);
  });

  it('is also right if the parcel arrives between approval and sending', async () => {
    const { id } = await lateCase({ totalPence: 9000 });
    await decideNextStep(id);
    await waitAnHour();
    await send('holding');
    await approve();
    await deliver();
    expect(await send()).toBe('cancel');
    expect(await emails()).toHaveLength(1);
  });
});

describe('failures reach staff', () => {
  it('reports Resend being down once, keeps the message, and clears the alert after recovery', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    const down = vi.spyOn(FakeEmail, 'findOneAndUpdate').mockRejectedValue(new Error('503 from Resend'));
    await expect(send()).rejects.toThrow('503');
    await expect(send()).rejects.toThrow('503');
    expect(await Alert.find().lean()).toMatchObject([{ type: 'email_down', status: 'open', count: 2 }]);
    expect(await message()).toMatchObject({ status: 'pending', attempts: 2, reason: '503 from Resend' });

    down.mockRestore();
    expect(await send()).toBe('sent');
    expect(await Alert.findOne()).toMatchObject({ status: 'resolved' });
  });

  it('clears the alert when the email went out and only the answer was lost', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    const real = FakeEmail.findOneAndUpdate.bind(FakeEmail);
    vi.spyOn(FakeEmail, 'findOneAndUpdate').mockImplementationOnce(async (...args) => {
      await real(...args);
      throw new Error('timeout');
    });
    await expect(send()).rejects.toThrow('timeout');
    expect(await Alert.findOne()).toMatchObject({ type: 'email_down', status: 'open' });

    expect(await send()).toBe('sent');
    expect(await FakeEmail.countDocuments()).toBe(1);
    expect(await Alert.findOne()).toMatchObject({ status: 'resolved' });
  });

  it('records a job that failed every try, and clears it when the job works', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    const messageId = (await message())._id.toString();
    const report = { url: `${env.SERVER_URL}/api/jobs/send-message`, status: 500, sourceBody: Buffer.from(JSON.stringify({ messageId })).toString('base64'), dlqId: 'x' };
    expect((await job('failed', report)).status).toBe(200);
    expect(await Alert.findOne()).toMatchObject({ type: 'job_failed', key: `job_failed:send-message:${messageId}` });

    expect((await job('send-message', { messageId })).body).toEqual({ result: 'sent' });
    expect((await Alert.findOne()).status).toBe('resolved');
    expect((await request(app).post('/api/jobs/failed').send(report)).status).toBe(401);
  });

  it('notices when the 30-minute check stops, without giving away details', async () => {
    const monitor = () => request(app).get('/api/health/monitor');
    expect((await monitor()).body).toEqual({ status: 'attention', problems: ['schedule_stopped'] });

    expect((await job('check-shipments')).status).toBe(200);
    expect(await monitor()).toMatchObject({ status: 200, body: { status: 'ok', problems: [] } });

    await JobRun.updateOne({}, { lastFinishedAt: new Date(Date.now() - 2 * HOUR) });
    expect((await monitor()).status).toBe(503);
  });

  it('continues waiting cases from the 30-minute check', async () => {
    const { id } = await lateCase();
    await job('check-shipments');
    expect((await load(id)).stage).toBe('ready_to_send');
    expect(publishJob).toHaveBeenCalledWith('send-message', expect.anything(), expect.anything());
  });

  it('keeps one open alert when several failures arrive at once', async () => {
    const report = { url: `${env.SERVER_URL}/api/jobs/check-shipments` };
    await Promise.all([1, 2, 3, 4].map(() => job('failed', report)));
    expect(await Alert.find().lean()).toMatchObject([{ count: 4 }]);
  });
});
