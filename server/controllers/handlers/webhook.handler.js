import { AppError } from '../../config/errors.js';
import { handleDeliveryEvent, handleIncomingEmails } from '../services/inbox.service.js';
import { handleCarrierEvent, handleZendeskEvent } from '../services/webhook.service.js';

export async function carrierWebhook(req, res) {
  res.json({ result: await handleCarrierEvent(req.valid.body) });
}

// Zendesk sends an event again only after a 409, so that is what a failure returns.
export async function zendeskWebhook(req, res) {
  try {
    res.json({ result: await handleZendeskEvent(req.valid.body) });
  } catch (error) {
    console.error('Zendesk event failed:', error);
    throw new AppError(409, 'This event could not be processed yet');
  }
}

export async function incomingEmails(req, res) {
  res.json({ results: await handleIncomingEmails(req.valid.body.items) });
}

export async function deliveryEvent(req, res) {
  res.json({ result: await handleDeliveryEvent(req.valid.body) });
}
