import { AppError } from '../../config/errors.js';
import { handleEmailEvent } from '../services/inbox.service.js';
import { handle17trackEvent, handleCarrierEvent, handleZendeskEvent } from '../services/webhook.service.js';

export async function carrierWebhook(req, res) {
  res.json({ result: await handleCarrierEvent(req.valid.body) });
}

export async function track17Webhook(req, res) {
  res.json({ result: await handle17trackEvent(req.valid.body, req.get('sign')) });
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

export async function emailWebhook(req, res) {
  res.json({ result: await handleEmailEvent(req.valid.body) });
}
