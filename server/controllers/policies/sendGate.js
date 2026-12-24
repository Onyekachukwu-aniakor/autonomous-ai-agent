import { inCheckedLanguage, quietUntil } from './contactRules.js';
import { localDate, newEtaOf } from './delayRules.js';
import { checkFinalText } from './factCheck.js';

const READY_STAGE = { delay_update: 'ready_to_send', holding: 'awaiting_approval' };
// A message is saved a moment before its case moves on, so it can get here early.
const EARLY_STAGES = { delay_update: ['investigated', 'awaiting_approval'], holding: ['investigated'] };

const cancel = (reason, nextStage) => ({ action: 'cancel', reason, nextStage });
const hold = (reason) => ({ action: 'hold', reason });

// The last check before a customer hears anything. Everything passed in must be
// freshly read. Answers with one of:
//   send    { text }
//   wait    { until }      quiet hours; checked again then
//   hold    stays in the outbox and is tried again by the scheduled check
//   cancel  { nextStage }  no longer right to send
export function checkMessage({ message, delayCase, shipment, customer, order, settings, comments, sentCount, now }) {
  const { messageType: type, payload } = message;

  if (settings.offSwitch) return hold('The off switch is on');

  // Has anything changed since this was written?
  if (delayCase.status !== 'open') return cancel('The case is closed');
  if (delayCase.factsKey !== payload.factsKey) return cancel('The parcel changed after this was written');
  if (delayCase.stage === 'with_staff') return cancel('Staff have taken over the case');
  if (type === 'holding' && settings.pilotMode) return cancel('Holding messages are off during the pilot');
  if (EARLY_STAGES[type].includes(delayCase.stage)) return hold('The case is not ready yet');
  if (delayCase.stage !== READY_STAGE[type]) return cancel('No longer needed');
  if (comments.some((c) => c.public && c.author !== 'agent')) {
    return cancel('Staff or the customer have already written on the ticket', 'with_staff');
  }

  const { text, language } = inCheckedLanguage(payload, settings);
  const eta = type === 'holding' ? null : newEtaOf(shipment, localDate(now, customer.timeZone));
  const problems = checkFinalText({ text, language, orderNumber: order.orderNumber, firstName: customer.firstName, eta });
  if (problems.length) return cancel(problems.join('; '), 'with_staff');

  // Contact rules
  const next = (stage) => (type === 'holding' ? undefined : stage);
  if (!customer.acceptsUpdates) return cancel('The customer has opted out of updates', next('investigated'));
  if (sentCount >= settings.maxMessagesPerDelivery) return cancel('The message limit is reached', next('notified'));
  const until = quietUntil(now, customer.timeZone, settings);
  if (until) return { action: 'wait', until, reason: 'Quiet hours' };

  return { action: 'send', text };
}
