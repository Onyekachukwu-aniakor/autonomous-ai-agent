import { AppError } from '../../config/errors.js';
import Approval from '../../models/Approval.js';
import DelayCase from '../../models/DelayCase.js';
import Outbox from '../../models/Outbox.js';
import Settings from '../../models/Settings.js';
import { publishJob } from '../integrations/qstash/index.js';
import { checkMessage } from '../policies/sendGate.js';
import { checkShipment } from './delay.service.js';
import { queueInvestigations } from './investigation.service.js';
import { ensureTicket, postPublicReply } from './ticket.service.js';

const LOCK_MS = 330_000; // longer than Vercel lets a request run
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

// Saves a message to be sent. The key allows one of each type per ETA version.
// A cancelled one was never sent, so newer wording may take its place.
export async function saveMessage({ delayCase, type, payload, sendAfter = new Date() }) {
  const idempotencyKey = messageKey(delayCase._id, type, payload.etaVersion);
  try {
    return await Outbox.findOneAndUpdate(
      { idempotencyKey, status: { $ne: 'sent' } },
      {
        $set: { payload, sendAfter, status: 'pending' },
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

async function markSent(message, delayCase) {
  const now = new Date();
  await DelayCase.updateOne({ _id: delayCase._id, firstNotifiedAt: null }, { firstNotifiedAt: now });
  if (message.messageType === 'delay_update') {
    await DelayCase.updateOne(
      { _id: delayCase._id, stage: 'ready_to_send', factsKey: message.payload.factsKey },
      { stage: 'notified', notifiedEtaVersion: message.payload.etaVersion },
    );
  }
  // Last, so that a crash above is finished by the next try.
  await Outbox.updateOne({ _id: message._id }, { $set: { status: 'sent', sentAt: now }, $unset: { reason: 1 } });
}

async function markCancelled(message, delayCase, { reason, nextStage }) {
  await Outbox.updateOne({ _id: message._id, status: 'pending' }, { status: 'cancelled', reason });
  if (!nextStage) return;
  await DelayCase.updateOne(
    { _id: delayCase._id, status: 'open', factsKey: message.payload.factsKey },
    { stage: nextStage, ...(nextStage === 'notified' && { notifiedEtaVersion: message.payload.etaVersion }) },
  );
  if (nextStage === 'with_staff') {
    await Approval.updateMany({ delayCase: delayCase._id, status: 'pending' }, { status: 'withdrawn' });
  }
}

async function sendLocked(message, shipmentId) {
  const settings = await Settings.load();
  if (settings.offSwitch) return 'hold';

  // Asks the carrier again. This may close the case or send it back to the agent.
  await checkShipment(shipmentId, { settings });

  const delayCase = await DelayCase.findById(message.delayCase).populate(['shipment', 'customer', 'order']).lean();
  const { shipment, customer, order } = delayCase;

  // An earlier try may have posted it and then been cut off before saving that.
  let ticket = delayCase.zendeskTicketId ? await ensureTicket(delayCase, { customer, order }) : null;
  const comments = ticket?.comments ?? [];
  const { text, english } = message.payload;
  if (comments.some((c) => c.public && c.author === 'agent' && [text, english].includes(c.body))) {
    await markSent(message, delayCase);
    return 'sent';
  }

  const decision = checkMessage({
    message, delayCase, shipment, customer, order, settings, comments,
    sentCount: await countSent(shipment._id),
    now: new Date(),
  });
  switch (decision.action) {
    case 'send':
      ticket ??= await ensureTicket(delayCase, { customer, order });
      await postPublicReply(delayCase, ticket.id, decision.text);
      await markSent(message, delayCase);
      return 'sent';
    case 'wait': {
      const waiting = await Outbox.findOneAndUpdate(
        { _id: message._id },
        { sendAfter: decision.until, reason: decision.reason },
        { returnDocument: 'after' },
      );
      await publishSend(waiting);
      return 'wait';
    }
    case 'hold':
      await Outbox.updateOne({ _id: message._id }, { reason: decision.reason });
      return 'hold';
    default:
      await markCancelled(message, delayCase, decision);
      await queueInvestigations({ _id: delayCase._id }); // does nothing unless it needs a new look
      return 'cancel';
  }
}

// Sends one message if it is due and still right. Safe to repeat or run at once.
export async function sendMessage(messageId) {
  const due = { _id: messageId, status: 'pending', sendAfter: { $lte: new Date() } };
  const found = await Outbox.findOne(due).lean();
  if (!found) return 'not_due';

  const now = new Date();
  const locked = await DelayCase.findOneAndUpdate(
    { _id: found.delayCase, $or: [{ sendingUntil: null }, { sendingUntil: { $lt: now } }] },
    { sendingUntil: new Date(now.getTime() + LOCK_MS) },
  ).lean();
  if (!locked) throw new AppError(503, 'Another message on this case is being sent'); // QStash tries again

  try {
    const message = await Outbox.findOne(due).lean(); // it may have gone while we waited
    if (!message) return 'not_due';
    return await sendLocked(message, locked.shipment);
  } catch (error) {
    await Outbox.updateOne({ _id: messageId }, { $inc: { attempts: 1 }, $set: { reason: error.message } });
    throw error;
  } finally {
    await DelayCase.updateOne({ _id: found.delayCase }, { $unset: { sendingUntil: 1 } });
  }
}

// Queues messages that are due but whose job was lost, held or kept failing.
export async function sendDueMessages() {
  const { offSwitch } = await Settings.load();
  if (offSwitch) return;
  const due = await Outbox.find({ status: 'pending', sendAfter: { $lte: new Date() } })
    .sort({ sendAfter: 1 })
    .limit(SWEEP_LIMIT)
    .select('sendAfter')
    .lean();
  await Promise.all(due.map(publishSend));
}
