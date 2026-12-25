import Shipment from '../../models/Shipment.js';
import WebhookEvent from '../../models/WebhookEvent.js';
import { fakeCarrier, track17 } from '../integrations/carrier/index.js';
import { helpdesk } from '../integrations/helpdesk/index.js';
import { checkShipment } from './delay.service.js';
import { queueInvestigations } from './investigation.service.js';
import { syncTicket } from './ticket.service.js';

async function saveEvent(key, payload) {
  try {
    return await WebhookEvent.create({ ...key, payload });
  } catch (error) {
    if (error.code !== 11000) throw error;
    return WebhookEvent.findOne(key);
  }
}

// Does the work once per event. One saved earlier but never finished is processed
// again, so a crash halfway does not lose it. If the work fails, the sender sees
// an error and sends the event again.
export async function processOnce(key, payload, work) {
  const event = await saveEvent(key, payload);
  if (event.status === 'processed' || event.status === 'ignored') return 'duplicate';

  const finish = (status, error) =>
    WebhookEvent.updateOne(
      { _id: event._id },
      { $set: { status, processedAt: new Date(), ...(error && { error }) }, ...(!error && { $unset: { error: 1 } }) },
    );
  try {
    const ignoredBecause = await work();
    const status = ignoredBecause ? 'ignored' : 'processed';
    await finish(status, ignoredBecause);
    return status;
  } catch (error) {
    await finish('failed', error.message);
    throw error;
  }
}

function handleParcelEvent(carrier, eventId, payload) {
  const { trackingNumber } = payload;
  return processOnce({ source: carrier.name, eventId }, payload, async () => {
    const shipment = await Shipment.exists({ carrier: carrier.name, trackingNumber });
    // Sending it again would not help. If the order is added later, the scheduled
    // check picks the parcel up.
    if (!shipment) return 'Unknown tracking number';
    await checkShipment(shipment._id);
    await queueInvestigations({ shipment: shipment._id });
    return null;
  });
}

export const handleCarrierEvent = (payload) => handleParcelEvent(fakeCarrier, payload.eventId, payload);

// 17TRACK gives its events no ID, but the signature is different for each. Only the
// number is kept, because the rest can include the customer's address.
export async function handle17trackEvent({ event, data }, signature) {
  if (!data?.number) return 'ignored'; // such as the test button in its dashboard
  return handleParcelEvent(track17, signature, { event, trackingNumber: data.number });
}

// Only used if tickets are kept in Zendesk.
export function handleZendeskEvent({ id, type, detail }) {
  if (helpdesk.name !== 'zendesk') return 'ignored';
  return processOnce({ source: helpdesk.name, eventId: id }, { type, ticketId: detail.id }, async () =>
    (await syncTicket(detail.id)) === 'ignored' ? 'Not about a late delivery' : null,
  );
}
