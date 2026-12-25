import { AppError } from '../../config/errors.js';
import DelayCase from '../../models/DelayCase.js';
import Ticket from '../../models/Ticket.js';
import { email } from '../integrations/email/index.js';
import * as ownDesk from '../integrations/helpdesk/ownDesk.js';
import { caseSummary } from './case.service.js';
import { takeOver } from './closing.service.js';
import { paginate } from './paginate.js';
import { applyTicket, callEmail, caseOfTicket } from './ticket.service.js';

// What staff do with tickets in the dashboard.
const SHOWN = '-replyKey -comments.requestId -comments.email.key -comments.email.messageId';

export async function listTickets({ page, limit, status }) {
  const [list, waiting] = await Promise.all([
    paginate(Ticket, { ...(status && { status }) }, { page, limit, sort: { updatedAt: -1, _id: -1 }, select: '-replyKey -comments' }),
    Ticket.countDocuments({ status: 'open' }),
  ]);
  return { ...list, waiting, emailMode: email.mode };
}

async function findTicket(id) {
  const ticket = await Ticket.findById(id).lean();
  if (!ticket) throw new AppError(404, 'Ticket not found');
  return { ...ticket, id: ticket._id.toString() };
}

export async function getTicket(id) {
  const found = await findTicket(id);
  const delayCase = await caseOfTicket(found);
  const [ticket, details] = await Promise.all([
    Ticket.findById(id).select(SHOWN).populate('comments.staff', 'name').lean(),
    delayCase && DelayCase.findById(delayCase._id).select('status stage cause closedReason order shipment').populate(caseSummary).lean(),
  ]);
  return { ticket, case: details, emailMode: email.mode };
}

// The agent stops before the reply goes out, so the customer never hears from both.
export async function replyToTicket(id, { text, requestId }, userId) {
  const ticket = await findTicket(id);
  const delayCase = await caseOfTicket(ticket);
  if (delayCase) await takeOver(delayCase._id);
  try {
    await callEmail(() => ownDesk.addPublicReply(id, text, { author: 'staff', staff: userId, requestId }));
  } catch (error) {
    if (error.refused) throw new AppError(502, 'The email was not sent. Please try again later');
    throw new AppError(502, 'We could not confirm that the email was sent. Try again: it will not be sent twice');
  }
  return getTicket(id);
}

export async function addStaffNote(id, { text, requestId }, userId) {
  await findTicket(id);
  await ownDesk.addPrivateNote(id, text, { author: 'staff', staff: userId, requestId });
  return getTicket(id);
}

// Solving a ticket also closes its case.
export async function setTicketStatus(id, status) {
  await findTicket(id);
  const ticket = await ownDesk.setStatus(id, status);
  const delayCase = await caseOfTicket(ticket);
  if (delayCase) await applyTicket(delayCase, ticket);
  return getTicket(id);
}
