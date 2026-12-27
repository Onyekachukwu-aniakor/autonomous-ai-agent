import Customer from '../../models/Customer.js';
import DelayCase from '../../models/DelayCase.js';
import Outbox from '../../models/Outbox.js';
import { email as provider } from '../integrations/email/index.js';
import * as ownDesk from '../integrations/helpdesk/ownDesk.js';
import { recordFailure } from './automation.service.js';
import { takeOver } from './closing.service.js';
import { emailText } from './emailText.js';
import { addNote, callEmail, caseOfTicket, syncTicket } from './ticket.service.js';
import { processOnce } from './webhook.service.js';

const UNREADABLE = '(We could not read this email because the Resend limit was reached. Open it in Resend, or ask the customer to send it again.)';
const NOT_GENUINE = 'This email may not really be from this address, so it was not linked to any order. Check before you share anything.';

function header(headers, name) {
  const key = Object.keys(headers ?? {}).find((k) => k.toLowerCase() === name);
  return key ? String([headers[key]].flat()[0]).trim() : '';
}

const addressIn = (from) => (/<([^<>]+)>\s*$/.exec(from)?.[1] ?? from).trim().toLowerCase();

// Only the full header has the sender's name, as in "Ada Obi <ada@example.com>".
function nameIn(headers) {
  const name = /^(.*)<[^<>]+>\s*$/.exec(header(headers, 'from'))?.[1].replaceAll('"', '').trim();
  return name && !name.startsWith('=?') ? name.slice(0, 100) : undefined;
}

// Out-of-office answers and reports from mail servers.
function isAutomatic({ from, headers }) {
  const auto = header(headers, 'auto-submitted').toLowerCase();
  return (
    (auto !== '' && auto !== 'no') ||
    header(headers, 'x-autoreply') !== '' ||
    ['auto_reply', 'bulk', 'junk'].includes(header(headers, 'precedence').toLowerCase()) ||
    /^(mailer-daemon|postmaster)@/.test(addressIn(from))
  );
}

// An email over the limit cannot be fetched, but staff must still hear of it.
async function fetchEmail(event) {
  try {
    return await callEmail(() => provider.getReceivedEmail(event.email_id));
  } catch (error) {
    if (error.code !== 'email_above_quota') throw error;
    return { ...event, text: UNREADABLE };
  }
}

async function receive(event) {
  const requestId = event.email_id;
  const item = await fetchEmail(event);
  const automatic = isAutomatic(item);
  const email = {
    body: emailText(item),
    requestId,
    attachments: item.attachments?.length ? item.attachments.map((a) => a.filename || 'file') : undefined,
  };

  const addresses = [item, event].flatMap(({ to, cc, bcc, received_for: receivedFor }) => [to, cc, bcc, receivedFor].flatMap((list) => list ?? []));
  const replyKey = ownDesk.replyKeyIn(addresses.map(addressIn));
  const answered = replyKey && (await ownDesk.addCustomerReply(replyKey, { ...email, automatic }));
  if (answered) {
    await syncTicket(answered);
    return null;
  }

  if (automatic) return 'An automatic email';
  const address = addressIn(item.from);
  const genuine = item.authentication?.dmarc !== 'fail';
  const customer = genuine && (await Customer.findOne({ email: address }).select('_id').lean());
  const ticketId = await ownDesk.createCustomerTicket({
    ...email,
    requester: { name: nameIn(item.headers) ?? address, email: address },
    customer: customer?._id,
    subject: item.subject?.trim().slice(0, 200) || 'No subject',
  });
  // Anyone could write someone else's address, so this must not stop their updates.
  if (genuine) await syncTicket(ticketId);
  else await ownDesk.addPrivateNote(ticketId, NOT_GENUINE, { requestId: `${requestId}:note` });
  return null;
}

const PROBLEMS = {
  'email.bounced': ({ bounce }) =>
    bounce?.type === 'Permanent'
      ? 'the address does not exist or refused it'
      : 'it could not be delivered, for example because the inbox is full',
  'email.suppressed': () => 'Resend blocked it because of an earlier bounce or complaint',
  'email.failed': ({ failed }) => `Resend could not send it${failed?.reason ? ` (${failed.reason.replaceAll('_', ' ')})` : ''}`,
};
const COMPLAINT = 'The customer marked our email as spam. Please do not email them again without checking.';

export const EMAIL_EVENTS = ['email.received', 'email.complained', ...Object.keys(PROBLEMS)];

// If nothing else reached the customer, they have not been told after all.
async function forgetNotified(delayCase, ticket) {
  const arrived = ticket.comments.some((c) => c.author !== 'customer' && c.public && !c.bounced);
  if (!arrived) await DelayCase.updateOne({ _id: delayCase._id }, { $unset: { firstNotifiedAt: 1 } });
}

async function notDelivered(type, data) {
  const problem = PROBLEMS[type]?.(data);
  const about = { key: data.tags?.key, messageId: data.email_id };
  const ticket = problem ? await ownDesk.markBounced(about, problem) : await ownDesk.reopenForEmail(about);
  if (!ticket) return 'Not one of our emails';
  await addNote(ticket, problem ? `An email did not reach the customer: ${problem}.` : COMPLAINT);
  const delayCase = await caseOfTicket(ticket);
  if (!delayCase) return null;
  if (problem) await forgetNotified(delayCase, ticket);
  await takeOver(delayCase._id);
  const latest = await Outbox.findOne({ delayCase: delayCase._id, action: 'public_reply', status: 'sent' }).sort({ sentAt: -1 }).select('automatic').lean();
  if (latest?.automatic) await recordFailure(latest._id);
  return null;
}

// Resend tells us about one email at a time. Customers' words belong on the ticket
// only, so they are not stored with the event.
export async function handleEmailEvent({ type, data }) {
  if (!EMAIL_EVENTS.includes(type) || !data.email_id) return 'ignored';
  if (type === 'email.received') {
    return processOnce({ source: 'email', eventId: data.email_id }, { attachments: data.attachments?.length ?? 0 }, () => receive(data));
  }
  return processOnce({ source: 'email-delivery', eventId: `${type}:${data.email_id}` }, { type }, () => notDelivered(type, data));
}
