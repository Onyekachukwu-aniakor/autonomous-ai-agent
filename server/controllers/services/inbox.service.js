import { createHash } from 'node:crypto';
import Customer from '../../models/Customer.js';
import DelayCase from '../../models/DelayCase.js';
import * as ownDesk from '../integrations/helpdesk/ownDesk.js';
import { takeOver } from './closing.service.js';
import { addNote, caseOfTicket, syncTicket } from './ticket.service.js';
import { processOnce } from './webhook.service.js';

const MAX_TEXT = 20_000;
const SPAM_SCORE = 6; // where Brevo's spam checker, rspamd, starts marking emails by default

function header(headers, name) {
  const key = Object.keys(headers ?? {}).find((k) => k.toLowerCase() === name);
  return key ? String([headers[key]].flat()[0]).trim().toLowerCase() : '';
}

// Out-of-office answers and reports from mail servers.
function isAutomatic({ From, Headers }) {
  const auto = header(Headers, 'auto-submitted');
  return (
    (auto !== '' && auto !== 'no') ||
    header(Headers, 'x-autoreply') !== '' ||
    ['auto_reply', 'bulk', 'junk'].includes(header(Headers, 'precedence')) ||
    /^(mailer-daemon|postmaster)@/i.test(From.Address)
  );
}

function bodyOf({ ExtractedMarkdownMessage, RawTextBody }) {
  const text = [ExtractedMarkdownMessage, RawTextBody].find((t) => t?.trim())?.trim();
  if (!text) return '(This email has no text.)';
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}\n\n(Shortened)` : text;
}

async function receive(item, requestId) {
  const { From, To, Cc, Recipients, Subject, Attachments, SpamScore, Spam } = item;
  const automatic = isAutomatic(item);
  const email = { body: bodyOf(item), requestId, attachments: Attachments?.length ? Attachments.map((a) => a.Name || 'file') : undefined };

  const addresses = [...(Recipients ?? []), ...[...(To ?? []), ...(Cc ?? [])].map((m) => m.Address)];
  const replyKey = ownDesk.replyKeyIn(addresses);
  let ticketId = replyKey && (await ownDesk.addCustomerReply(replyKey, { ...email, automatic }));
  if (!ticketId) {
    if (automatic) return 'An automatic email';
    if ((SpamScore ?? Spam?.Score ?? 0) >= SPAM_SCORE) return 'Looks like spam';
    const address = From.Address.trim().toLowerCase();
    const customer = await Customer.findOne({ email: address }).select('_id').lean();
    ticketId = await ownDesk.createCustomerTicket({
      ...email,
      requester: { name: From.Name || address, email: address },
      customer: customer?._id,
      subject: Subject?.trim().slice(0, 200) || 'No subject',
    });
  }
  await syncTicket(ticketId);
  return null;
}

// Each email is handled by itself, so one that fails does not hold up the rest.
// Brevo is told about a failure; emails already done are skipped if it repeats.
export async function handleIncomingEmails(items) {
  const results = [];
  let failure;
  for (const item of items) {
    const id = item.Uuid?.[0] ?? item.MessageId ?? createHash('sha256').update(JSON.stringify(item)).digest('hex');
    try {
      // Customers' words belong on the ticket only, so they are not stored here.
      results.push(await processOnce({ source: 'email', eventId: id }, { attachments: item.Attachments?.length ?? 0 }, () => receive(item, id)));
    } catch (error) {
      failure = error;
    }
  }
  if (failure) throw failure;
  return results;
}

const PROBLEMS = {
  hard_bounce: 'the address does not exist or refused it',
  soft_bounce: 'it could not be delivered, for example because the inbox is full',
  blocked: 'Brevo blocked it, for example because of an earlier bounce or complaint',
  invalid_email: 'the address is not valid',
  error: 'Brevo could not send it',
};
const COMPLAINT = 'The customer marked our email as spam. Please do not email them again without checking.';

// If nothing else reached the customer, they have not been told after all.
async function forgetNotified(delayCase, ticket) {
  const arrived = ticket.comments.some((c) => c.author === 'agent' && c.public && !c.bounced);
  if (!arrived) await DelayCase.updateOne({ _id: delayCase._id }, { $unset: { firstNotifiedAt: 1 } });
}

export async function handleDeliveryEvent({ event, 'message-id': messageId, tags }) {
  const problem = PROBLEMS[event];
  if (!problem && event !== 'spam') return 'ignored';
  const about = { keys: tags ?? [], messageId };

  return processOnce({ source: 'email-delivery', eventId: `${event}:${messageId ?? tags?.join()}` }, { event, messageId }, async () => {
    const ticket = problem ? await ownDesk.markBounced(about, problem) : await ownDesk.reopenForEmail(about);
    if (!ticket) return 'Not one of our emails';
    await addNote(ticket, problem ? `An email did not reach the customer: ${problem}.` : COMPLAINT);
    const delayCase = await caseOfTicket(ticket);
    if (!delayCase) return null;
    if (problem) await forgetNotified(delayCase, ticket);
    await takeOver(delayCase._id);
    return null;
  });
}
