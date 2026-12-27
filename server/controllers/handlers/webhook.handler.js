import { handleEmailEvent } from '../services/inbox.service.js';
import { handle17trackEvent, handleCarrierEvent } from '../services/webhook.service.js';

export async function carrierWebhook(req, res) {
  res.json({ result: await handleCarrierEvent(req.valid.body) });
}

export async function track17Webhook(req, res) {
  res.json({ result: await handle17trackEvent(req.valid.body, req.get('sign')) });
}

export async function emailWebhook(req, res) {
  res.json({ result: await handleEmailEvent(req.valid.body) });
}
