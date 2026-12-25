import Approval from '../../models/Approval.js';
import DelayCase from '../../models/DelayCase.js';
import { closeIncidentIfEmpty } from './incident.service.js';
import { publishTicketUpdate } from './outbox.service.js';

// The message staff were asked about is no longer wanted.
export const withdrawApprovals = (caseId) =>
  Approval.updateMany({ delayCase: caseId, status: 'pending' }, { status: 'withdrawn' });

// Staff do the talking from here. Anything in the outbox is stopped by the send gate.
export async function takeOver(caseId) {
  const { modifiedCount } = await DelayCase.updateOne(
    { _id: caseId, status: 'open', stage: { $ne: 'with_staff' } },
    { stage: 'with_staff' },
  );
  await withdrawApprovals(caseId);
  return modifiedCount === 1;
}

// Staff solved the ticket themselves, or it is about to be deleted.
const TICKET_IS_DONE = ['solved_by_staff', 'data_deleted'];

// The only place a case is closed. ticketDue asks for the ticket to be finished off.
export async function closeCase(caseId, closedReason, now = new Date()) {
  const closed = await DelayCase.findOneAndUpdate(
    { _id: caseId, status: 'open' },
    { status: 'closed', closedReason, closedAt: now, ...(!TICKET_IS_DONE.includes(closedReason) && { ticketDue: now }) },
    { returnDocument: 'after', runValidators: true },
  ).lean();
  if (!closed) return false;
  await Promise.all([withdrawApprovals(caseId), closeIncidentIfEmpty(closed.incident, now)]);
  if (closed.ticketDue) await publishTicketUpdate(closed);
  return true;
}
