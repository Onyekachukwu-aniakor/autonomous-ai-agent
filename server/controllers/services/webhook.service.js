import Shipment from '../../models/Shipment.js';
import WebhookEvent from '../../models/WebhookEvent.js';
import { carrier } from '../integrations/carrier/index.js';
import { checkShipment } from './delay.service.js';
import { queueInvestigations } from './investigation.service.js';

async function saveEvent(key, payload) {
  try {
    return await WebhookEvent.create({ ...key, payload });
  } catch (error) {
    if (error.code !== 11000) throw error;
    return WebhookEvent.findOne(key);
  }
}

// An event saved earlier but never finished is processed again, so a crash
// halfway does not lose it.
export async function handleCarrierEvent(payload) {
  const event = await saveEvent({ source: carrier.name, eventId: payload.eventId }, payload);
  if (event.status === 'processed' || event.status === 'ignored') return 'duplicate';

  const finish = (values) => WebhookEvent.updateOne({ _id: event._id }, { ...values, processedAt: new Date() });
  try {
    const shipment = await Shipment.exists({
      carrier: carrier.name,
      trackingNumber: payload.trackingNumber,
    });
    if (!shipment) {
      // Sending it again would not help. If the order is added later, the
      // scheduled check picks the parcel up.
      await finish({ status: 'ignored', error: 'Unknown tracking number' });
      return 'ignored';
    }
    await checkShipment(shipment._id);
    await queueInvestigations({ shipment: shipment._id });
    await WebhookEvent.updateOne(
      { _id: event._id },
      { $set: { status: 'processed', processedAt: new Date() }, $unset: { error: 1 } },
    );
    return 'processed';
  } catch (error) {
    await finish({ status: 'failed', error: error.message });
    throw error; // the carrier sees a failure and sends the event again
  }
}
