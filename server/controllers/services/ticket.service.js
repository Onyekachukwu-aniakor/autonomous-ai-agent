import mongoose from 'mongoose';
import Customer from '../../models/Customer.js';
import DelayCase from '../../models/DelayCase.js';
import Settings from '../../models/Settings.js';
import { emailSubject } from '../agent/templates.js';
import { helpdesk } from '../integrations/helpdesk/index.js';
import { clearAlert, raiseAlert } from './alert.service.js';
import { withCaseLock } from './caseLock.js';
import { closeCase, takeOver } from './closing.service.js';
import { publishTicketUpdate } from './outbox.service.js';

const SWEEP_LIMIT = 50; // keeps one check well inside the rate limits
const AT_ONCE = 5;
const FINISHED = ['solved', 'closed'];

const CLOSING_NOTES = {
  delivered: 'The carrier has marked the parcel as delivered.',
  delivered_before_contact: 'The parcel was delivered before the customer was contacted, so no message was sent.',
  back_on_track: 'The parcel is no longer late.',
  cancelled: 'The shipment was cancelled. The agent sent no message about this.',
  returned: 'The parcel was returned to the sender. The agent sent no message about this.',
};

// Every ticket call goes through here, so staff hear when something is down.
// Sending has its own alert, because reading a ticket can work while email does not.
async function watch(alert, what, work) {
  let result;
  try {
    result = await work();
  } catch (error) {
    await raiseAlert(alert, `${what} not working: ${error.message}`);
    throw error;
  }
  await clearAlert(alert);
  return result;
}
const callHelpdesk = (work) => watch('helpdesk_down', 'Tickets are', work);
export const callEmail = (work) => watch('email_down', 'Customer emails are', work);

// The ticket may have tidied spaces and punctuation, so compare the words only.
const plain = (text) => text.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
export const hasComment = (ticket, isPublic, ...texts) =>
  ticket.comments.some((c) => c.author === 'agent' && c.public === isPublic && texts.some((t) => t && plain(t) === plain(c.body)));

const isPublicReply = (comment) => comment.public && comment.author !== 'agent';

// An ID from Zendesk means nothing to our own desk, and the other way round.
const hasTicket = ({ ticketId, ticketSystem }) => Boolean(ticketId) && ticketSystem === helpdesk.name;

const findingNote = ({ cause, delayReason, investigation, draft }) =>
  [
    `Late delivery (${delayReason.replaceAll('_', ' ')}). Cause: ${cause.replaceAll('_', ' ')}.`,
    investigation?.summary,
    draft && draft.language !== 'en' && `Message in English: ${draft.english}`,
  ]
    .filter(Boolean)
    .join('\n\n');

export async function readTicket(delayCase) {
  if (!hasTicket(delayCase)) return null;
  const ticket = await callHelpdesk(() => helpdesk.getTicket(delayCase.ticketId));
  if (!ticket) throw new Error(`Ticket ${delayCase.ticketId} was not found`);
  return ticket;
}

// Call only inside withCaseLock, because Zendesk allows two tickets with the same
// external ID.
export async function openTicket(delayCase, { customer, order }) {
  const externalId = delayCase._id.toString();
  const subject = emailSubject(customer.language, order.orderNumber, await Settings.load());
  const ticket = await callHelpdesk(
    async () =>
      (await helpdesk.findTicketByExternalId(externalId)) ??
      (await helpdesk.createTicket({
        externalId,
        requester: { name: `${customer.firstName} ${customer.lastName}`, email: customer.email },
        customer: customer._id,
        subject,
        privateNote: findingNote(delayCase),
      })),
  );
  await DelayCase.updateOne(
    { _id: delayCase._id },
    { ticketId: ticket.id, ticketSystem: helpdesk.name, ticketStatus: ticket.status },
  );
  return ticket;
}

// Only sending.service.js calls this. Nothing else may write to a customer.
export async function postPublicReply(delayCase, ticketId, text) {
  const { status } = await callEmail(() => helpdesk.addPublicReply(ticketId, text));
  await DelayCase.updateOne({ _id: delayCase._id }, { ticketStatus: status });
}

export async function addNote(ticket, note) {
  if (!hasComment(ticket, false, note)) await callHelpdesk(() => helpdesk.addPrivateNote(ticket.id, note));
}

async function finishTicket(delayCase, ticket) {
  if (FINISHED.includes(ticket.status)) return;
  await addNote(ticket, CLOSING_NOTES[delayCase.closedReason]);
  // Leave it open for staff if they have the case, the customer wrote last, or an
  // email did not arrive.
  const lastPublic = ticket.comments.filter((c) => c.public).at(-1);
  if (delayCase.stage === 'with_staff' || (lastPublic && lastPublic.author !== 'agent') || ticket.comments.some((c) => c.bounced)) return;
  const { status } = await callHelpdesk(() => helpdesk.solveTicket(ticket.id));
  await DelayCase.updateOne({ _id: delayCase._id }, { ticketStatus: status });
}

// Brings the ticket up to date with the case: opens it, notes a new finding, or
// finishes it off. Safe to repeat.
export async function updateTicket(caseId) {
  return withCaseLock(caseId, async () => {
    const delayCase = await DelayCase.findById(caseId).populate(['customer', 'order']).lean();
    const { status, investigation, ticketDue } = delayCase;
    const missing = status === 'open' && investigation && !hasTicket(delayCase);
    if (!ticketDue && !missing) return 'not_due';

    const ticket = await readTicket(delayCase);
    if (status === 'closed') {
      if (ticket) await finishTicket(delayCase, ticket);
    } else if (ticket) await addNote(ticket, findingNote(delayCase));
    else await openTicket(delayCase, delayCase);

    // Not if something new became due while we worked.
    await DelayCase.updateOne({ _id: caseId, ticketDue }, { $unset: { ticketDue: 1 } });
    return 'updated';
  });
}

// Queues ticket work whose job was lost or kept failing.
export async function queueDueTickets() {
  const due = await DelayCase.find({
    $or: [
      { ticketDue: { $ne: null } },
      { status: 'open', investigation: { $exists: true }, ticketSystem: { $ne: helpdesk.name } },
    ],
  })
    .limit(SWEEP_LIMIT)
    .select('ticketDue')
    .lean();
  await Promise.all(due.map(publishTicketUpdate));
}

// Copies what people did on the ticket onto the case. Returns true if that changed
// who is in charge of it.
export async function applyTicket(delayCase, ticket) {
  const contacted = ticket.comments.find((c) => c.public && c.author === 'customer');
  await DelayCase.updateOne(
    { _id: delayCase._id },
    {
      ticketStatus: ticket.status,
      ticketSyncedAt: new Date(),
      ...(contacted && !delayCase.customerContactedAt && { customerContactedAt: contacted.createdAt }),
    },
    { runValidators: true },
  );
  if (delayCase.status !== 'open') return false;
  // The agent solves a ticket only after closing its case, so this was staff.
  if (FINISHED.includes(ticket.status)) return closeCase(delayCase._id, 'solved_by_staff');
  return ticket.comments.some(isPublicReply) ? takeOver(delayCase._id) : false;
}

// A new email from a customer whose parcel is late. Staff answer it, and the
// agent stops writing about any delay they may mean.
async function matchNewEmail(ticket) {
  const written = ticket.comments.filter((c) => c.public && c.author === 'customer').at(-1);
  if (!written || !ticket.requester?.email || FINISHED.includes(ticket.status)) return 'ignored';
  const customer = await Customer.findOne({ email: ticket.requester.email.toLowerCase() }).lean();
  // An older conversation is not about a delay we found later.
  const cases = customer
    ? await DelayCase.find({ customer: customer._id, status: 'open', createdAt: { $lte: written.createdAt } })
        .sort({ createdAt: 1 })
        .populate('order', 'orderNumber')
        .lean()
    : [];
  if (!cases.length) return 'ignored';

  for (const { _id, customerContactedAt } of cases) {
    if (!customerContactedAt) await DelayCase.updateOne({ _id }, { customerContactedAt: written.createdAt });
    await takeOver(_id);
  }
  const list = cases.map((c) => `order ${c.order.orderNumber}${hasTicket(c) ? ` (ticket ${c.ticketId})` : ''}`).join(', ');
  await addNote(ticket, `This customer has a late delivery: ${list}. The agent will send nothing more about it.`);
  return 'matched';
}

// The case may not have the ticket's ID yet, but the ticket always has the case's.
export const caseOfTicket = async ({ id, externalId }) =>
  (await DelayCase.findOne({ ticketId: id, ticketSystem: helpdesk.name }).lean()) ??
  (mongoose.isValidObjectId(externalId) ? DelayCase.findById(externalId).lean() : null);

// The event only tells us to look; the ticket itself is read fresh.
export async function syncTicket(ticketId) {
  const ticket = await callHelpdesk(() => helpdesk.getTicket(ticketId));
  if (!ticket) return 'ignored';
  const ours = await caseOfTicket(ticket);
  if (!ours) return matchNewEmail(ticket);
  await applyTicket(ours, ticket);
  return 'processed';
}

// An event can be lost, so open tickets are also read by the 30-minute check,
// longest-unseen first.
export async function syncOpenTickets() {
  const cases = await DelayCase.find({ status: 'open', ticketSystem: helpdesk.name })
    .sort({ ticketSyncedAt: 1 })
    .limit(SWEEP_LIMIT)
    .lean();
  for (let i = 0; i < cases.length; i += AT_ONCE) {
    const group = cases.slice(i, i + AT_ONCE);
    const results = await Promise.allSettled(group.map(async (c) => applyTicket(c, await readTicket(c))));
    const failed = results.filter((r) => r.status === 'rejected');
    failed.forEach(({ reason }) => console.error('Reading a ticket failed:', reason));
    if (failed.length === group.length) return; // it is down; the next check tries again
  }
}
