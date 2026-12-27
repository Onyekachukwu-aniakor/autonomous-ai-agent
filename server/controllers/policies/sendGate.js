import { approvalReasons } from './approvalRules.js';
import { inCheckedLanguage, quietUntil } from './contactRules.js';
import { findDelay, localDate, newEtaOf } from './delayRules.js';
import { checkFinalText } from './factCheck.js';

// These end a case, for a customer who was told about a delay that is now over.
export const FINAL_MESSAGES = ['delivered', 'back_on_track'];

const READY_STAGE = {
  delay_update: 'ready_to_send',
  holding: 'awaiting_approval',
  delivered: 'notified',
  back_on_track: 'notified',
};
// A message is saved a moment before its case moves on, so it can get here early.
const EARLY_STAGES = { delay_update: ['investigated', 'awaiting_approval'], holding: ['investigated'], delivered: [], back_on_track: [] };

const cancel = (reason, next) => ({ action: 'cancel', reason, ...next });
const hold = (reason) => ({ action: 'hold', reason });

// The date the text must give, and no other. Null means it may not give one.
function etaFor(type, shipment, today) {
  if (type === 'delay_update') return newEtaOf(shipment, today);
  return type === 'back_on_track' ? shipment.etaDate : null;
}

// The last check before a customer hears anything. Everything passed in must be
// freshly read. Answers with one of:
//   send    { text }
//   wait    { until }      quiet hours; checked again then
//   hold    stays in the outbox and is tried again by the scheduled check
//   cancel  { nextStage, close }  no longer right to send; the case may move or close
export function checkMessage({ message, delayCase, shipment, customer, order, settings, sentCount, now }) {
  const { messageType: type, payload } = message;
  const { timeZone } = customer;
  const isFinal = FINAL_MESSAGES.includes(type);

  if (settings.offSwitch) return hold('The off switch is on');

  // Has anything changed since this was written?
  if (delayCase.status !== 'open') return cancel('The case is closed');
  if (delayCase.factsKey !== payload.factsKey) return cancel('The parcel changed after this was written');
  if (delayCase.stage === 'with_staff') return cancel('Staff have taken over the case');
  if (type === 'holding' && (settings.pilotMode || !settings.holdingMessages)) return cancel('Holding messages are off');
  if (EARLY_STAGES[type].includes(delayCase.stage)) return hold('The case is not ready yet');
  if (delayCase.stage !== READY_STAGE[type]) return cancel('No longer needed');

  const isLate = Boolean(findDelay(shipment, { now, timeZone, silentParcelHours: settings.silentParcelHours }));
  if (isLate === isFinal) return cancel(isLate ? 'The parcel is late again' : 'The parcel is no longer late');
  if (isFinal && (type === 'delivered') !== (shipment.status === 'delivered')) return cancel('The parcel has moved on');
  if (type === 'back_on_track' && payload.etaVersion !== shipment.etaVersion) return cancel('The date has changed');

  const { text, language } = inCheckedLanguage(payload, settings);
  const eta = etaFor(type, shipment, localDate(now, timeZone));
  const problems = checkFinalText({ text, language, orderNumber: order.orderNumber, firstName: customer.firstName, eta });
  if (problems.length) return cancel(problems.join('; '), { nextStage: 'with_staff' });

  // Contact rules. A final message that may not be sent still ends the case.
  const next = (nextStage) => (isFinal ? { close: true } : type === 'delay_update' && { nextStage });
  if (!customer.acceptsUpdates) return cancel('The customer has opted out of updates', next('investigated'));
  if (type !== 'delivered' && sentCount >= settings.maxMessagesPerDelivery) {
    return cancel('The message limit is reached', next('notified'));
  }
  // Settings may have changed since it was released, such as pilot mode coming back on.
  if (type === 'delay_update' && message.automatic) {
    const { totalPence } = order;
    const reasons = approvalReasons({ settings, totalPence, cause: delayCase.cause, english: payload.english });
    if (reasons.length) return cancel('This now needs approval', { nextStage: 'investigated' });
  }
  const until = quietUntil(now, timeZone, settings);
  if (until) return { action: 'wait', until, reason: 'Quiet hours' };

  return { action: 'send', text };
}
