import { createHash, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { env } from '../../config/env.js';
import { FakeCarrierParcel } from '../../controllers/integrations/carrier/fakeCarrier.js';
import { carrier } from '../../controllers/integrations/carrier/index.js';
import { FakeEmail } from '../../controllers/integrations/email/fakeEmail.js';
import { addCustomerReply } from '../../controllers/integrations/helpdesk/ownDesk.js';
import { decideApproval } from '../../controllers/services/approval.service.js';
import { checkShipment } from '../../controllers/services/delay.service.js';
import { sendMessage } from '../../controllers/services/sending.service.js';
import AgentRun from '../../models/AgentRun.js';
import Approval from '../../models/Approval.js';
import Customer from '../../models/Customer.js';
import DelayCase from '../../models/DelayCase.js';
import Order from '../../models/Order.js';
import Outbox from '../../models/Outbox.js';
import Settings from '../../models/Settings.js';
import Shipment from '../../models/Shipment.js';
import Ticket from '../../models/Ticket.js';
import { CLEAR_CAUSES } from '../../models/constants.js';
import app from '../../server.js';

// One late parcel, T1, taken through the steps after an investigation.
export const HOUR = 3_600_000;
export const STAFF = '6'.repeat(24);
export const day = (offset) => new Date(Date.now() + offset * 24 * HOUR).toISOString().slice(0, 10);
export const words = (date) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));

// After the pilot, with every clear cause automatic. The quiet hours never apply, so
// tests pass at any time of day.
export const AUTOMATIC = { pilotMode: false, autoCauses: CLEAR_CAUSES, autoDailyLimit: 1000, holdingMessages: true, quietHoursStart: '00:00', quietHoursEnd: '00:00' };

export const setSettings = async (values) => {
  await Settings.load();
  await Settings.updateOne({ _id: 'global' }, values);
};

// Puts a case where phase 7 leaves it: investigated, with a draft.
export async function investigate(shipment, { cause = 'weather', language = 'en' } = {}) {
  const delayCase = await DelayCase.findOne({ shipment: shipment._id, status: 'open' });
  const { etaDate } = await Shipment.findById(shipment._id);
  const english = `Hi Ada, order O1 is late because of snow. It is now due on ${words(etaDate)}. Sorry.`;
  const text = language === 'fr' ? `Bonjour Ada, la commande O1 arrivera le ${new Intl.DateTimeFormat('fr', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(etaDate))}.` : english;
  await DelayCase.updateOne({ _id: delayCase._id }, { stage: 'investigated', cause, investigation: { summary: 'Snow in Hull.', source: 'claude' }, draft: { text, english, language, source: 'claude' } });
  await AgentRun.updateOne({ threadId: `${delayCase._id}:${delayCase.factsKey}` }, { delayCase: delayCase._id, status: 'completed' }, { upsert: true });
  return delayCase._id.toString();
}

export async function lateCase({ customer = {}, totalPence = 1000, ...options } = {}) {
  const owner = await Customer.create({ firstName: 'Ada', lastName: 'Obi', email: 'ada@example.org', ...customer });
  const order = await Order.create({ orderNumber: 'O1', customer: owner, totalPence, placedAt: new Date() });
  await FakeCarrierParcel.create({ trackingNumber: 'T1', status: 'in_transit', etaDate: day(3), events: [] });
  const shipment = await Shipment.create({ order, carrier: carrier.name, trackingNumber: 'T1', promisedDate: day(3), etaDate: day(3), etaVersion: 1 });
  await slip(6, shipment);
  return { id: await investigate(shipment, options), shipment };
}
export async function slip(days, shipment) {
  await carrier.addScan('T1', { status: 'exception', description: 'Heavy snow', location: 'Hull', etaDate: day(days) });
  await checkShipment(shipment._id);
}
export const deliver = async () => carrier.addScan('T1', { status: 'delivered', description: 'Delivered', location: 'Hull' });

export const load = (id) => DelayCase.findById(id).lean();
export const message = (type = 'delay_update') => Outbox.findOne({ messageType: type }).sort({ createdAt: -1 }).lean();
export const send = async (type) => sendMessage((await message(type))._id);
export const emails = async () => (await FakeEmail.find().sort({ _id: 1 }).lean()).map((e) => e.text);
export const approve = async (body = {}) => decideApproval((await Approval.findOne({ status: 'pending' }))._id, { decision: 'approved', ...body }, STAFF);

export function job(name, payload = {}) {
  const url = `/api/jobs/${name}`;
  const body = JSON.stringify(payload);
  const signature = jwt.sign({ body: createHash('sha256').update(body).digest('base64url') }, env.QSTASH_CURRENT_SIGNING_KEY, { issuer: 'Upstash', subject: `${env.SERVER_URL}${url}`, expiresIn: 300 });
  return request(app).post(url).set('upstash-signature', signature).send(body);
}

// Writes on the ticket without telling the rest of the app, as if that was lost.
export async function customerWrites(ticketId, body) {
  const { replyKey } = await Ticket.findById(ticketId);
  return addCustomerReply(replyKey, { body, requestId: randomUUID() });
}
