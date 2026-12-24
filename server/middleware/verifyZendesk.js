import { env } from '../config/env.js';
import { bodyBytes, hmacMatches, invalidSignature } from './signature.js';

// Zendesk signs the timestamp followed directly by the raw body.
// https://developer.zendesk.com/documentation/webhooks/verifying/
export function verifyZendesk(req, res, next) {
  const timestamp = req.get('x-zendesk-webhook-signature-timestamp');
  const valid =
    Boolean(timestamp) &&
    hmacMatches({
      secret: env.ZENDESK_WEBHOOK_SECRET,
      content: [timestamp, bodyBytes(req)],
      signature: req.get('x-zendesk-webhook-signature'),
      encoding: 'base64',
    });
  if (!valid) throw invalidSignature();
  next();
}
