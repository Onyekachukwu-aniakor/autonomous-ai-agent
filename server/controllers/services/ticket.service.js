import DelayCase from '../../models/DelayCase.js';
import { zendesk } from '../integrations/zendesk/index.js';
import { clearAlert, raiseAlert } from './alert.service.js';

// Every call to Zendesk goes through here, so staff hear when it is down.
async function callZendesk(work) {
  let result;
  try {
    result = await work();
  } catch (error) {
    await raiseAlert('zendesk_down', `Zendesk is not working: ${error.message}`);
    throw error;
  }
  await clearAlert('zendesk_down');
  return result;
}

const privateNote = ({ cause, delayReason, investigation, draft }) =>
  [
    `Late delivery (${delayReason}). Cause: ${cause}.`,
    investigation?.summary,
    draft && draft.language !== 'en' && `Message in English: ${draft.english}`,
  ]
    .filter(Boolean)
    .join('\n\n');

// Finds or creates the case's ticket. Call only while holding the case's send
// lock, because Zendesk itself allows two tickets with the same external ID.
export async function ensureTicket(delayCase, { customer, order }) {
  return callZendesk(async () => {
    if (delayCase.zendeskTicketId) {
      const ticket = await zendesk.getTicket(delayCase.zendeskTicketId);
      if (!ticket) throw new Error(`Ticket ${delayCase.zendeskTicketId} was not found`);
      return ticket;
    }
    const externalId = delayCase._id.toString();
    const ticket =
      (await zendesk.findTicketByExternalId(externalId)) ??
      (await zendesk.createTicket({
        externalId,
        requester: { name: `${customer.firstName} ${customer.lastName}`, email: customer.email },
        subject: `Your order ${order.orderNumber}`,
        privateNote: privateNote(delayCase),
      }));
    await DelayCase.updateOne({ _id: delayCase._id }, { zendeskTicketId: ticket.id, ticketStatus: ticket.status });
    return ticket;
  });
}

// The outbox is the only caller. Nothing else may write to a customer.
export async function postPublicReply(delayCase, ticketId, text) {
  const ticket = await callZendesk(() => zendesk.addPublicReply(ticketId, text));
  await DelayCase.updateOne({ _id: delayCase._id }, { ticketStatus: ticket.status });
}
