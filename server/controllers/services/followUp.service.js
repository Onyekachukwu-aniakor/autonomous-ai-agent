import Outbox from '../../models/Outbox.js';
import { fillIn, formatDate, supportedLanguage } from '../agent/templates.js';
import { TEMPLATES } from '../agent/templateText.js';
import { messageKey, queueMessage } from './outbox.service.js';

// Without a date from the carrier there is nothing true to say yet, so a parcel
// that is merely moving again waits for a date or for delivery.
function finalType({ status, etaDate }, today) {
  if (status === 'delivered') return 'delivered';
  return etaDate && etaDate >= today ? 'back_on_track' : null;
}

// For a customer who was told about a delay that is now over. Sending it closes
// the case. Safe to repeat.
export async function queueFinalMessage(delayCase, shipment, today) {
  const type = finalType(shipment, today);
  if (!type) return;
  const { etaDate, etaVersion, order } = shipment;
  const idempotencyKey = messageKey(delayCase._id, type, etaVersion);
  if (await Outbox.exists({ idempotencyKey, status: { $in: ['pending', 'sent'] } })) return;

  const template = type === 'delivered' ? 'delivered' : 'backOnTrack';
  const write = (language) =>
    fillIn(TEMPLATES[language][template], {
      firstName: order.customer.firstName,
      orderNumber: order.orderNumber,
      ...(etaDate && { newEta: formatDate(etaDate, language) }),
    });
  const language = supportedLanguage(order.customer.language);
  await queueMessage({
    delayCase,
    type,
    automatic: true,
    payload: { text: write(language), english: write('en'), language, factsKey: delayCase.factsKey, etaVersion },
  });
}
