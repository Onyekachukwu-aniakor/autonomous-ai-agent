import DelayCase from '../../models/DelayCase.js';
import Outbox from '../../models/Outbox.js';
import Settings from '../../models/Settings.js';
import { publishJob } from '../integrations/qstash/index.js';

const SWEEP_LIMIT = 100;

export const messageKey = (caseId, type, etaVersion) => `${caseId}:${type}:${etaVersion}`;

// Never throws: the 30-minute check sends anything whose job was lost.
export async function publishSend({ _id, sendAfter }) {
  try {
    await publishJob('send-message', { messageId: _id.toString() }, {
      deduplicationId: `send-${_id}-${sendAfter.getTime()}`,
      notBefore: sendAfter,
      flowControl: { key: 'send', parallelism: 5 },
    });
  } catch (error) {
    console.error(`Queueing message ${_id} failed:`, error);
  }
}

// Asks for a case's ticket to be brought up to date. Never throws: ticketDue on
// the case remembers it, and the 30-minute check queues anything that was missed.
export async function publishTicketUpdate({ _id, ticketDue }) {
  try {
    await publishJob('update-ticket', { caseId: _id.toString() }, {
      ...(ticketDue && { deduplicationId: `ticket-${_id}-${ticketDue.getTime()}` }),
      flowControl: { key: 'ticket', parallelism: 5 },
    });
  } catch (error) {
    console.error(`Queueing the ticket of case ${_id} failed:`, error);
  }
}

// Saves a message to be sent. The key allows one of each type per ETA version.
// A cancelled one was never sent, so newer wording may take its place.
export async function saveMessage({ delayCase, type, payload, sendAfter = new Date(), automatic = false }) {
  const idempotencyKey = messageKey(delayCase._id, type, payload.etaVersion);
  try {
    return await Outbox.findOneAndUpdate(
      { idempotencyKey, status: { $ne: 'sent' } },
      {
        $set: { payload, sendAfter, status: 'pending', automatic },
        $setOnInsert: { delayCase: delayCase._id, action: 'public_reply', messageType: type },
        $unset: { reason: 1 },
      },
      { upsert: true, returnDocument: 'after', runValidators: true },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    return null; // already sent
  }
}

export const queueMessage = async (message) => {
  const saved = await saveMessage(message);
  if (saved) await publishSend(saved);
};

// Messages the customer has had about this parcel, over all of its cases.
export async function countSent(shipmentId) {
  const cases = await DelayCase.distinct('_id', { shipment: shipmentId });
  return Outbox.countDocuments({
    delayCase: { $in: cases },
    action: 'public_reply',
    status: 'sent',
    messageType: { $ne: 'delivered' },
  });
}

// Queues messages that are due but whose job was lost, held or kept failing.
export async function sendDueMessages() {
  const { offSwitch } = await Settings.load();
  if (offSwitch) return; // they would only be held again
  const due = await Outbox.find({ status: 'pending', sendAfter: { $lte: new Date() } })
    .sort({ sendAfter: 1 })
    .limit(SWEEP_LIMIT)
    .select('sendAfter')
    .lean();
  await Promise.all(due.map(publishSend));
}
