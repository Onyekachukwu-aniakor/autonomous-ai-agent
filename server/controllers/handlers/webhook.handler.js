import { AppError } from '../../config/errors.js';
import { handleCarrierEvent } from '../services/webhook.service.js';

export async function carrierWebhook(req, res) {
  res.json({ result: await handleCarrierEvent(req.valid.body) });
}

// Arrives in phase 9. An error is honest: a 200 would tell Zendesk the event
// was handled, and it would be lost.
export function zendeskWebhook() {
  throw new AppError(501, 'Signature accepted, but this event is not processed yet');
}
