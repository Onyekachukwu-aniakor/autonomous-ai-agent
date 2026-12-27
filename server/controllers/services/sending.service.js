import DelayCase from '../../models/DelayCase.js';
import Outbox from '../../models/Outbox.js';
import Settings from '../../models/Settings.js';
import { FINAL_MESSAGES, checkMessage } from '../policies/sendGate.js';
import { clearAlert } from './alert.service.js';
import { decideNextStep } from './approval.service.js';
import { recordFailure } from './automation.service.js';
import { withCaseLock } from './caseLock.js';
import { closeCase, withdrawApprovals } from './closing.service.js';
import { checkShipment } from './delay.service.js';
import { queueInvestigations } from './investigation.service.js';
import { countSent, publishSend } from './outbox.service.js';
import { applyTicket, hasComment, openTicket, postPublicReply, readTicket } from './ticket.service.js';

async function markSent({ _id, messageType, payload }, delayCase) {
  const now = new Date();
  await DelayCase.updateOne({ _id: delayCase._id, firstNotifiedAt: null }, { firstNotifiedAt: now });
  if (messageType === 'delay_update') {
    await DelayCase.updateOne(
      { _id: delayCase._id, stage: 'ready_to_send', factsKey: payload.factsKey },
      { stage: 'notified', notifiedEtaVersion: payload.etaVersion },
    );
  }
  if (FINAL_MESSAGES.includes(messageType)) await closeCase(delayCase._id, messageType, now);
  // Last, so that a crash above is finished by the next try.
  await Outbox.updateOne({ _id }, { $set: { status: 'sent', sentAt: now }, $unset: { reason: 1 } });
}

async function markCancelled(message, delayCase, { reason, nextStage, close }) {
  if (close) await closeCase(delayCase._id, message.messageType);
  if (nextStage) {
    await DelayCase.updateOne(
      { _id: delayCase._id, status: 'open', factsKey: message.payload.factsKey },
      { stage: nextStage, ...(nextStage === 'notified' && { notifiedEtaVersion: message.payload.etaVersion }) },
    );
    if (nextStage === 'with_staff') await withdrawApprovals(delayCase._id);
  }
  await Outbox.updateOne({ _id: message._id, status: 'pending' }, { status: 'cancelled', reason });
}

const loadCase = (id) => DelayCase.findById(id).populate(['shipment', 'customer', 'order']).lean();

async function sendLocked(message) {
  const settings = await Settings.load();
  if (settings.offSwitch) return 'hold';

  let delayCase = await loadCase(message.delayCase);
  // Asks the carrier again. This may close the case or send it back to the agent.
  await checkShipment(delayCase.shipment._id, { settings });

  // An earlier try may have posted it and then been cut off before saving that.
  let ticket = await readTicket(delayCase);
  if (ticket && hasComment(ticket, true, message.payload.text, message.payload.english)) {
    await markSent(message, delayCase);
    if (message.attempts) await clearAlert('email_down'); // only the answer was lost
    return 'sent';
  }
  // Staff or the customer may have acted without the webhook reaching us.
  if (ticket) await applyTicket(delayCase, ticket);

  delayCase = await loadCase(message.delayCase);
  const { shipment, customer, order } = delayCase;
  const decision = checkMessage({
    message, delayCase, shipment, customer, order, settings,
    sentCount: await countSent(shipment._id),
    now: new Date(),
  });
  switch (decision.action) {
    case 'send':
      ticket ??= await openTicket(delayCase, { customer, order });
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
      if (message.automatic && decision.nextStage === 'with_staff') await recordFailure(message._id);
      if (decision.nextStage === 'investigated') await decideNextStep(delayCase._id); // asks staff, if it still may be sent
      await queueInvestigations({ _id: delayCase._id }); // does nothing unless it needs a new look
      return 'cancel';
  }
}

// Sends one message if it is due and still right. Safe to repeat or run at once.
export async function sendMessage(messageId) {
  const due = { _id: messageId, status: 'pending', sendAfter: { $lte: new Date() } };
  const found = await Outbox.findOne(due).lean();
  if (!found) return 'not_due';

  return withCaseLock(found.delayCase, async () => {
    const message = await Outbox.findOne(due).lean(); // it may have gone while we waited
    if (!message) return 'not_due';
    try {
      return await sendLocked(message);
    } catch (error) {
      await Outbox.updateOne({ _id: messageId }, { $inc: { attempts: 1 }, $set: { reason: error.message } });
      throw error;
    }
  });
}
