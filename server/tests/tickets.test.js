import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../config/env.js';
import { carrier } from '../controllers/integrations/carrier/index.js';
import { FakeEmail, FakeReceivedEmail, replyDomain } from '../controllers/integrations/email/fakeEmail.js';
import * as desk from '../controllers/integrations/helpdesk/ownDesk.js';
import { publishJob } from '../controllers/integrations/qstash/index.js';
import { decideNextStep } from '../controllers/services/approval.service.js';
import { createSessionToken } from '../controllers/services/auth.service.js';
import { checkShipment } from '../controllers/services/delay.service.js';
import { emailText } from '../controllers/services/emailText.js';
import { queueDueTickets, syncOpenTickets, updateTicket } from '../controllers/services/ticket.service.js';
import Alert from '../models/Alert.js';
import Approval from '../models/Approval.js';
import Customer from '../models/Customer.js';
import DelayCase from '../models/DelayCase.js';
import Outbox from '../models/Outbox.js';
import Ticket from '../models/Ticket.js';
import User from '../models/User.js';
import WebhookEvent from '../models/WebhookEvent.js';
import app from '../server.js';
import { AUTOMATIC, customerWrites, day, deliver, emails, investigate, job, lateCase, load, message, send, setSettings, slip, words } from './helpers/lateCase.js';
import { useDatabase } from './helpers/useDatabase.js';

vi.mock('../controllers/integrations/qstash/index.js', () => ({ publishJob: vi.fn() }));

useDatabase();

const KEY = Buffer.from('a-test-key-for-signing');
const SECRET = `whsec_${KEY.toString('base64')}`;
beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  env.RESEND_WEBHOOK_SECRET = SECRET;
  await setSettings({ ...AUTOMATIC });
});
afterEach(() => {
  vi.restoreAllMocks();
  delete env.RESEND_WEBHOOK_SECRET;
});

const ticketOf = async (id) => Ticket.findOne({ externalId: id }).lean();
const notes = async (id) => (await ticketOf(id)).comments.filter((c) => !c.public).map((c) => c.body);

function resend(body, { id = 'msg_1', time = Math.floor(Date.now() / 1000), key = KEY, ...headers } = {}) {
  const text = JSON.stringify(body);
  const signature = createHmac('sha256', key).update(`${id}.${time}.${text}`).digest('base64');
  const signed = { 'svix-id': id, 'svix-timestamp': String(time), 'svix-signature': `v1,b2xk v1,${signature}`, ...headers };
  return request(app).post('/api/webhooks/resend').set('content-type', 'application/json').set(signed).send(text);
}
const newEmail = (extra = {}) => ({
  id: randomUUID(),
  from: 'ADA@example.org',
  to: [`support@${replyDomain}`],
  cc: [],
  received_for: [],
  subject: 'My parcel',
  text: 'Where is it?\n\nOn Mon, 4 Jan 2027 at 10:00, Delivery updates <a@shop.test>\nwrote:\n> our email\n>\n',
  html: null,
  headers: { from: '"Ada Obi" <ADA@example.org>' },
  authentication: { spf: 'pass', dkim: 'pass', dmarc: 'pass' },
  attachments: [],
  ...extra,
});
const received = ({ id, from, to, subject, attachments }) => ({ type: 'email.received', data: { email_id: id, from, to, subject, attachments } });
// Resend's webhook has no text. The email itself is fetched afterwards.
async function receive(email) {
  await FakeReceivedEmail.updateOne({ _id: email.id }, { email }, { upsert: true });
  return resend(received(email));
}
// The customer presses "Reply" on the last email they had.
async function replyEmail(extra = {}) {
  const { replyTo } = await FakeEmail.findOne().sort({ _id: -1 });
  return newEmail({ to: [`Delivery updates <${replyTo}>`], ...extra });
}
async function bounce(type = 'email.bounced', extra = {}) {
  const { key, messageId } = await FakeEmail.findOne().sort({ _id: -1 });
  const bounce = type === 'email.bounced' ? { type: 'Permanent' } : undefined;
  return resend({ type, data: { email_id: messageId, to: ['ada@example.org'], tags: { key }, bounce, ...extra } });
}

async function staff() {
  const user = await User.create({ name: 'Sam', email: `${randomUUID()}@shop.test`, passwordHash: 'x' });
  const cookie = `session=${createSessionToken(user)}`;
  const call = (method) => (path, body) => request(app)[method](`/api/tickets${path}`).set('cookie', cookie).send(body);
  return { user, get: call('get'), post: call('post'), patch: call('patch') };
}

// A case whose customer has had the delay update.
async function toldCase(options) {
  const late = await lateCase(options);
  await updateTicket(late.id);
  await decideNextStep(late.id);
  expect(await send()).toBe('sent');
  return { ...late, ticketId: (await load(late.id)).ticketId };
}
const recheck = ({ shipment }) => checkShipment(shipment._id);

describe('tickets', () => {
  it('are opened once per case with a private note, even for a customer who opted out', async () => {
    const { id } = await lateCase({ customer: { acceptsUpdates: false } });
    await Promise.allSettled([1, 2, 3].map(() => updateTicket(id)));
    await updateTicket(id);

    expect(await Ticket.countDocuments()).toBe(1);
    expect(await notes(id)).toEqual([expect.stringContaining('Snow in Hull')]);
    expect(await emails()).toEqual([]);
    expect(await load(id)).toMatchObject({ ticketStatus: 'new', ticketSystem: 'own-desk' });
  });

  it('get a note when a new investigation finds something else, but not the same note twice', async () => {
    const { id, shipment } = await toldCase();
    await slip(9, shipment);
    await investigate(shipment, { cause: 'carrier_backlog' });
    for (let i = 0; i < 2; i += 1) {
      await DelayCase.updateOne({ _id: id }, { ticketDue: new Date() });
      await updateTicket(id);
    }
    expect(await notes(id)).toHaveLength(2);
    expect((await load(id)).ticketDue).toBeUndefined();
  });

  it('are opened again if the case’s ticket was in another system', async () => {
    const { id } = await lateCase();
    await DelayCase.updateOne({ _id: id }, { ticketId: 'from-another-system', ticketSystem: 'other' });
    await queueDueTickets();
    expect(publishJob).toHaveBeenCalledWith('update-ticket', { caseId: id }, expect.anything());
    expect((await job('update-ticket', { caseId: id })).body).toEqual({ result: 'updated' });
    expect((await load(id)).ticketId).toBe((await ticketOf(id))._id.toString());
  });
});

describe('when the delay is over', () => {
  it('sends the delivered message, solves the ticket and closes the case, once', async () => {
    const late = await toldCase();
    await deliver();
    await recheck(late);
    await recheck(late);
    expect(await send('delivered')).toBe('sent');
    await updateTicket(late.id);
    await updateTicket(late.id);

    expect(await load(late.id)).toMatchObject({ status: 'closed', closedReason: 'delivered', ticketStatus: 'solved' });
    expect(await emails()).toHaveLength(2);
    expect((await emails())[1]).toContain('marked your order O1 as delivered');
    expect((await ticketOf(late.id)).status).toBe('solved');
    expect((await notes(late.id)).at(-1)).toContain('delivered');
  });

  it('says it is back on track, with the carrier’s date, and opens a new case if it slips later', async () => {
    const late = await toldCase();
    await carrier.addScan('T1', { status: 'in_transit', description: 'Moving again', location: 'Leeds', etaDate: day(2) });
    await recheck(late);
    expect(await send('back_on_track')).toBe('sent');
    expect((await emails())[1]).toContain(`expected on ${words(day(2))}`);
    expect(await load(late.id)).toMatchObject({ status: 'closed', closedReason: 'back_on_track' });

    await slip(8, late.shipment);
    expect(await DelayCase.countDocuments({ status: 'open' })).toBe(1);
  });

  it('says nothing about being on track while the carrier gives no date', async () => {
    const late = await toldCase();
    await carrier.addScan('T1', { status: 'in_transit', description: 'Moving again', location: 'Leeds', etaDate: null });
    await recheck(late);
    expect(await message('back_on_track')).toBeNull();
    expect((await load(late.id)).status).toBe('open');
  });

  it('sends "delivered" instead if the parcel arrives before "back on track" goes', async () => {
    const late = await toldCase();
    await carrier.addScan('T1', { status: 'in_transit', description: 'Moving again', location: 'Leeds', etaDate: day(2) });
    await recheck(late);
    await deliver();
    expect(await send('back_on_track')).toBe('cancel');
    expect(await send('delivered')).toBe('sent');
    expect(await emails()).toHaveLength(2);
  });

  it('is not repeated or lost when the server stops after sending the last message', async () => {
    const late = await toldCase();
    await deliver();
    await recheck(late);
    vi.spyOn(Outbox, 'updateOne').mockRejectedValueOnce(new Error('crash'));
    await expect(send('delivered')).rejects.toThrow('crash');
    expect(await send('delivered')).toBe('sent');
    expect(await emails()).toHaveLength(2);
    expect((await load(late.id)).status).toBe('closed');
  });

  it('closes without a final message for a customer who has since opted out', async () => {
    const late = await toldCase();
    await deliver();
    await recheck(late);
    await Customer.updateOne({}, { acceptsUpdates: false });
    expect(await send('delivered')).toBe('cancel');
    expect(await load(late.id)).toMatchObject({ status: 'closed', closedReason: 'delivered' });
  });

  it.each(['cancelled', 'returned'])('adds a note and solves the ticket when %s, without a message', async (status) => {
    const late = await toldCase();
    await carrier.addScan('T1', { status, description: status, location: 'Hull' });
    await recheck(late);
    await updateTicket(late.id);
    expect((await ticketOf(late.id)).status).toBe('solved');
    expect((await notes(late.id)).at(-1)).toContain(status);
    expect(await emails()).toHaveLength(1);
  });

  it('leaves the ticket open for staff who have taken over', async () => {
    const late = await toldCase();
    await receive(await replyEmail());
    await deliver();
    await recheck(late);
    await updateTicket(late.id);
    expect(await load(late.id)).toMatchObject({ status: 'closed', closedReason: 'delivered' });
    expect((await ticketOf(late.id)).status).toBe('open');
    expect(await emails()).toHaveLength(1);
  });

  it('does not solve a ticket the customer has just written on', async () => {
    const late = await toldCase();
    await deliver();
    await recheck(late);
    await send('delivered');
    await customerWrites(late.ticketId, 'I do not have it!');
    await updateTicket(late.id);
    expect((await ticketOf(late.id)).status).toBe('open');
  });
});

describe('emails from customers', () => {
  it('go on the ticket, hand the case to staff and stop the agent', async () => {
    const { id, ticketId, shipment } = await toldCase();
    const email = await replyEmail({ attachments: [{ filename: 'photo.jpg', content_type: 'image/jpeg' }] });
    expect((await receive(email)).body).toEqual({ result: 'processed' });
    expect((await receive(email)).body).toEqual({ result: 'duplicate' });

    const { comments, status } = await Ticket.findById(ticketId).lean();
    expect(status).toBe('open');
    expect(comments.filter((c) => c.author === 'customer')).toMatchObject([{ public: true, body: 'Where is it?', attachments: ['photo.jpg'] }]);
    const saved = await load(id);
    expect(saved).toMatchObject({ stage: 'with_staff', ticketStatus: 'open' });
    expect(saved.customerContactedAt.getTime()).toBeGreaterThan(saved.firstNotifiedAt.getTime());
    await slip(12, shipment);
    expect((await load(id)).stage).toBe('with_staff');
    expect(JSON.stringify(await WebhookEvent.find().lean())).not.toContain('Where is it?');
  });

  it('are not added twice when the server stops halfway', async () => {
    const { id, ticketId } = await toldCase();
    const email = await replyEmail();
    vi.spyOn(DelayCase, 'findOne').mockImplementationOnce(() => { throw new Error('down'); });
    expect((await receive(email)).status).toBe(500);
    expect((await receive(email)).body).toEqual({ result: 'processed' });
    expect((await Ticket.findById(ticketId)).comments.filter((c) => c.author === 'customer')).toHaveLength(1);
    expect((await load(id)).stage).toBe('with_staff');
  });

  it('keep out-of-office answers as a note, and let the agent carry on', async () => {
    const { id, ticketId } = await toldCase();
    await receive(await replyEmail({ headers: { 'Auto-Submitted': 'auto-replied' }, text: 'I am away' }));
    expect(await notes(id)).toContain('I am away');
    expect(await Ticket.findById(ticketId)).toMatchObject({ status: 'pending' });
    expect((await load(id)).stage).toBe('notified');
  });

  it('match a new email to the late order, with one note for staff', async () => {
    const { id } = await lateCase();
    await updateTicket(id);
    await decideNextStep(id);
    const email = newEmail();
    await receive(email);
    await receive(email);

    expect(await load(id)).toMatchObject({ stage: 'with_staff', customerContactedAt: expect.any(Date) });
    const saved = await Ticket.findOne({ externalId: /^email:/ }).lean();
    expect(saved).toMatchObject({ status: 'open', subject: 'My parcel', customer: expect.anything(), requester: { name: 'Ada Obi' } });
    expect(saved.comments.filter((c) => !c.public).map((c) => c.body)).toEqual([expect.stringContaining('order O1')]);
    expect(await send()).toBe('cancel');
  });

  it('from anyone else become a ticket, and leave late parcels alone', async () => {
    const { id } = await lateCase();
    await receive(newEmail({ from: 'bo@example.org', headers: null, subject: null, text: ' ' }));
    expect(await Ticket.find().lean()).toMatchObject([{ status: 'open', subject: 'No subject', requester: { name: 'bo@example.org', email: 'bo@example.org' } }]);
    expect((await load(id)).stage).toBe('investigated');
  });

  it('are ignored when they are automatic and answer nothing', async () => {
    for (const extra of [{ headers: { precedence: 'bulk' } }, { from: 'MAILER-DAEMON@mail.test' }]) {
      expect((await receive(newEmail(extra))).body).toEqual({ result: 'ignored' });
    }
    expect(await Ticket.countDocuments()).toBe(0);
  });

  it('that pretend to be from a customer do not stop their updates', async () => {
    const { id } = await lateCase();
    const email = newEmail({ authentication: { dmarc: 'fail' } });
    vi.spyOn(WebhookEvent, 'updateOne').mockImplementationOnce(() => { throw new Error('down'); });
    await receive(email);
    await receive(email);
    expect((await load(id)).stage).toBe('investigated');
    const { customer, comments } = await Ticket.findOne().lean();
    expect(customer).toBeUndefined();
    expect(comments).toMatchObject([{ author: 'customer' }, { public: false, body: expect.stringContaining('may not really be') }]);
  });

  it('still reach staff when the Resend limit stops us reading them', async () => {
    const { id, ticketId } = await toldCase();
    vi.spyOn(FakeReceivedEmail, 'findById').mockImplementationOnce(() => { throw Object.assign(new Error('403'), { code: 'email_above_quota' }); });
    expect((await receive(await replyEmail())).body).toEqual({ result: 'processed' });
    expect((await Ticket.findById(ticketId)).comments.at(-1)).toMatchObject({ author: 'customer', body: expect.stringContaining('could not read') });
    expect((await load(id)).stage).toBe('with_staff');
    expect(await Alert.findOne()).toMatchObject({ type: 'email_down' });
  });

  it('still reach their ticket after the reply domain has changed', async () => {
    const { ticketId } = await toldCase();
    const { replyKey } = await Ticket.findById(ticketId);
    await receive(newEmail({ to: [`ticket-${replyKey}@old.example.com`] }));
    expect((await Ticket.findById(ticketId)).comments.at(-1).author).toBe('customer');
    expect(await Ticket.countDocuments()).toBe(1);
  });

  it('with a made-up reply address reach no existing ticket', async () => {
    const { ticketId } = await toldCase();
    await receive(newEmail({ to: [`ticket-${'a'.repeat(32)}@${replyDomain}`], from: 'eve@example.org' }));
    expect((await Ticket.findById(ticketId)).comments.some((c) => c.author === 'customer')).toBe(false);
    expect(await Ticket.countDocuments()).toBe(2);
  });

  it('are refused without a good, recent signature, or when no secret is set', async () => {
    const event = received(newEmail());
    const old = Math.floor(Date.now() / 1000) - 600;
    for (const options of [{ key: 'wrong' }, { 'svix-signature': '' }, { time: old }, { time: 'x' }, { 'svix-id': 'other' }]) {
      expect((await resend(event, options)).status).toBe(401);
    }
    delete env.RESEND_WEBHOOK_SECRET;
    expect((await resend(event)).status).toBe(401);
    expect((await resend(event, { key: '' })).status).toBe(401);
    expect(await WebhookEvent.countDocuments()).toBe(0);
  });

  it('can be large', async () => {
    expect((await receive(newEmail({ text: 'y'.repeat(50_000) }))).body).toEqual({ result: 'processed' });
    expect((await Ticket.findOne()).comments[0].body.length).toBeLessThan(21_000);
  });
});

describe('the text of an email', () => {
  it.each([
    ['Yes\r\n\r\nOn 1 Jan, Shop <a@b.c> wrote:\r\n> Hi', 'Yes'],
    ['> Is it blue?\nNo, red', '> Is it blue?\nNo, red'], // answered underneath
    ['Here is what I need:\n> a refund', 'Here is what I need:'],
    ['> only a quote', '> only a quote'],
    ['Look > here', 'Look > here'],
  ])('%j is shown as %j', (text, shown) => expect(emailText({ text })).toBe(shown));

  it('comes from the HTML when there is nothing else', () => {
    const html = '<head><title>x</title></head><style>p{}</style><p>Hello &amp; <b>thanks</b></p>\n<p>Where&#39;s it?<br>&lt;b&gt;</p><script>bad()</script>';
    expect(emailText({ text: null, html })).toBe("Hello & thanks\nWhere's it?\n<b>");
  });
});

describe('sending the email', () => {
  // The email goes, but the server stops before it hears so.
  const cutOff = () => vi.spyOn(FakeEmail, 'findOneAndUpdate').mockImplementationOnce(async ({ key }, { $setOnInsert }) => {
    await FakeEmail.create({ key, ...$setOnInsert });
    throw new Error('timeout');
  });

  it('uses a private reply address for each ticket', async () => {
    const { ticketId } = await toldCase();
    const { replyKey } = await Ticket.findById(ticketId);
    expect(await FakeEmail.findOne()).toMatchObject({ to: 'ada@example.org', subject: 'Your order O1', replyTo: `ticket-${replyKey}@${replyDomain}` });
  });

  it('is not repeated when the answer from Resend was lost', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    cutOff();
    await expect(send()).rejects.toThrow('timeout');
    expect(await send()).toBe('sent');
    expect(await emails()).toHaveLength(1);
    expect((await load(id)).stage).toBe('notified');
  });

  it('counts as sent even if the parcel arrives before the next try', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    cutOff();
    await expect(send()).rejects.toThrow('timeout');
    await deliver();
    expect(await send()).toBe('sent');
    expect(await emails()).toHaveLength(1);
  });

  it('is not repeated when the next try is refused either', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    cutOff();
    vi.spyOn(FakeEmail, 'findOne').mockReturnValueOnce({ lean: () => null }).mockReturnValueOnce({ lean: () => null });
    await expect(send()).rejects.toThrow('timeout');
    vi.spyOn(FakeEmail, 'findOneAndUpdate').mockRejectedValueOnce(Object.assign(new Error('429'), { refused: true }));
    await send().catch(() => {});
    await send().catch(() => {});
    expect(await emails()).toHaveLength(1);
    expect((await load(id)).stage).toBe('notified');
  });

  it('is tried again after a refusal, on the same ticket', async () => {
    const { id } = await lateCase();
    await decideNextStep(id);
    vi.spyOn(FakeEmail, 'findOneAndUpdate').mockRejectedValueOnce(Object.assign(new Error('400'), { refused: true }));
    await expect(send()).rejects.toThrow('400');
    expect((await ticketOf(id)).comments.at(-1).email.status).toBe('failed');
    expect(await send()).toBe('sent');
    expect((await ticketOf(id)).comments.filter((c) => c.public)).toMatchObject([{ email: { status: 'sent' } }]);
  });
});

describe('emails that do not arrive', () => {
  it('go to staff, and the customer no longer counts as told', async () => {
    const { id, ticketId } = await toldCase();
    expect((await bounce()).body).toEqual({ result: 'processed' });
    expect((await bounce()).body).toEqual({ result: 'duplicate' });
    expect(await Ticket.findById(ticketId).lean()).toMatchObject({ status: 'open', comments: [{}, { email: { status: 'bounced' } }, { public: false }] });
    const saved = await load(id);
    expect(saved.stage).toBe('with_staff');
    expect(saved.firstNotifiedAt).toBeUndefined();
    expect((await message()).failedAt).toBeInstanceOf(Date); // counts towards the automatic stop
  });

  it('are found by their ID if Resend leaves out the tags', async () => {
    const { id } = await toldCase();
    expect((await bounce('email.suppressed', { tags: undefined })).body).toEqual({ result: 'processed' });
    expect((await load(id)).stage).toBe('with_staff');
  });

  it('are handled on the next try if the report comes before we saved the sending', async () => {
    const { id, ticketId } = await toldCase();
    const email = (status) => Ticket.updateOne({ _id: ticketId, 'comments.public': true }, { 'comments.$.email.status': status });
    await email('sending');
    expect((await bounce()).status).toBe(500);
    await email('sent');
    expect((await bounce()).body).toEqual({ result: 'processed' });
    expect((await load(id)).stage).toBe('with_staff');
  });

  it('keep the ticket open when it was the last message', async () => {
    const late = await toldCase();
    await deliver();
    await recheck(late);
    await send('delivered');
    await bounce();
    await updateTicket(late.id);
    expect((await ticketOf(late.id)).status).toBe('open');
  });

  it('warn staff when the customer marks one as spam', async () => {
    const { id } = await toldCase();
    await bounce('email.complained');
    expect((await notes(id)).at(-1)).toContain('spam');
    expect(await load(id)).toMatchObject({ stage: 'with_staff', firstNotifiedAt: expect.any(Date) });
  });

  it('are ignored when they are about someone else’s email or good news', async () => {
    const { id } = await toldCase();
    expect((await bounce('email.bounced', { tags: { category: 'newsletter' }, email_id: 'other' })).body).toEqual({ result: 'ignored' });
    expect((await bounce('email.delivered')).body).toEqual({ result: 'ignored' });
    expect((await load(id)).stage).toBe('notified');
  });
});

describe('staff in the dashboard', () => {
  it('see the ticket with its order, but not the private reply address', async () => {
    const { id, ticketId } = await toldCase();
    const { get } = await staff();
    const list = (await get('?status=pending')).body;
    expect(list).toMatchObject({ total: 1, waiting: 0, items: [{ _id: ticketId, subject: 'Your order O1' }] });
    const { body } = await get(`/${ticketId}`);
    expect(body).toMatchObject({ case: { _id: id, stage: 'notified', order: { orderNumber: 'O1' } }, ticket: { comments: [{ public: false }, { public: true, email: { status: 'sent' } }] } });
    expect(JSON.stringify([list, body])).not.toMatch(/replyKey|"key"|messageId|requestId/);
    expect((await get(`/${'a'.repeat(24)}`)).status).toBe(404);
    expect((await request(app).get('/api/tickets')).status).toBe(401);
  });

  it('answer the customer once, and the agent steps back', async () => {
    const { id } = await lateCase({ totalPence: 9000 });
    await decideNextStep(id);
    await updateTicket(id);
    const { ticketId } = await load(id);
    const { post } = await staff();
    const reply = { text: 'I am on it.', requestId: randomUUID() };
    const [first, second] = await Promise.all([post(`/${ticketId}/replies`, reply), post(`/${ticketId}/replies`, reply)]);
    expect([first.status, second.status]).toEqual([200, 200]);
    await post(`/${ticketId}/replies`, reply);

    expect(await emails()).toEqual(['I am on it.']);
    expect(await load(id)).toMatchObject({ stage: 'with_staff', firstNotifiedAt: expect.any(Date) });
    expect((await Approval.findOne()).status).toBe('withdrawn');
    const { comments } = await Ticket.findById(ticketId).populate('comments.staff');
    expect(comments.at(-1)).toMatchObject({ author: 'staff', staff: { name: 'Sam' }, email: { status: 'sent' } });
  });

  it('are told when a reply was not sent, and can press send again', async () => {
    const { ticketId } = await toldCase();
    const { get, post } = await staff();
    vi.spyOn(FakeEmail, 'findOneAndUpdate').mockRejectedValueOnce(Object.assign(new Error('401'), { refused: true }));
    const reply = { text: 'Hello', requestId: randomUUID() };
    const failed = await post(`/${ticketId}/replies`, reply);
    expect(failed.status).toBe(502);
    expect(failed.body.error).toContain('was not sent');
    expect((await get(`/${ticketId}`)).body.ticket.comments.at(-1).email.status).toBe('failed');
    expect(await Alert.findOne({ status: 'open' })).toMatchObject({ type: 'email_down' });
    expect((await post(`/${ticketId}/replies`, reply)).status).toBe(200);
    expect(await emails()).toHaveLength(2);
    expect(await Alert.countDocuments({ status: 'open' })).toBe(0);
  });

  it('add notes the customer never sees, without stopping the agent', async () => {
    const { id, ticketId } = await toldCase();
    const { post } = await staff();
    await post(`/${ticketId}/notes`, { text: 'Called the depot', requestId: randomUUID() });
    expect(await notes(id)).toContain('Called the depot');
    expect(await emails()).toHaveLength(1);
    expect((await load(id)).stage).toBe('notified');
  });

  it('solve a ticket, which closes the case and does not reopen it for the same delay', async () => {
    const { id, ticketId, shipment } = await toldCase();
    const { patch } = await staff();
    expect((await patch(`/${ticketId}/status`, { status: 'solved' })).body).toMatchObject({ ticket: { status: 'solved' }, case: { closedReason: 'solved_by_staff' } });
    await checkShipment(shipment._id);
    expect(await DelayCase.countDocuments()).toBe(1);
    expect((await patch(`/${ticketId}/status`, { status: 'open' })).body.ticket.status).toBe('open');
    expect((await load(id)).status).toBe('closed');
  });

  it('cannot send an empty message or an unknown status', async () => {
    const { ticketId } = await toldCase();
    const { post, patch } = await staff();
    expect((await post(`/${ticketId}/replies`, { text: '  ', requestId: randomUUID() })).status).toBe(400);
    expect((await patch(`/${ticketId}/status`, { status: 'new' })).status).toBe(400);
  });
});

describe('when an event is lost', () => {
  it('notices a reply just before sending', async () => {
    const { id, ticketId, shipment } = await toldCase();
    await slip(9, shipment);
    await investigate(shipment);
    await decideNextStep(id);
    await customerWrites(ticketId, 'Hello?');
    expect(await send()).toBe('cancel');
    expect((await load(id)).stage).toBe('with_staff');
  });

  it('notices replies and solved tickets in the 30-minute check', async () => {
    const { id, ticketId } = await toldCase();
    await desk.solveTicket(ticketId);
    await job('check-shipments');
    expect(await load(id)).toMatchObject({ status: 'closed', closedReason: 'solved_by_staff' });
  });

  it('carries on when tickets cannot be read', async () => {
    await toldCase();
    vi.spyOn(Ticket, 'findById').mockRejectedValue(new Error('down'));
    await expect(syncOpenTickets()).resolves.toBeUndefined();
    expect((await job('check-shipments')).status).toBe(200);
  });
});
