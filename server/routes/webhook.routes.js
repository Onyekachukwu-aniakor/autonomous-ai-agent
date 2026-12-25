import express, { Router } from 'express';
import { carrierWebhook, deliveryEvent, incomingEmails, zendeskWebhook } from '../controllers/handlers/webhook.handler.js';
import { requireDatabase } from '../middleware/database.js';
import { parseVerifiedJson, rawBody } from '../middleware/signature.js';
import { validate } from '../middleware/validate.js';
import { verifyBrevo } from '../middleware/verifyBrevo.js';
import { verifyCarrier } from '../middleware/verifyCarrier.js';
import { verifyZendesk } from '../middleware/verifyZendesk.js';
import { carrierEventBody, deliveryEventBody, incomingEmailsBody, zendeskEventBody } from '../validators/webhook.validator.js';

const router = Router();

router.post(
  '/carrier',
  rawBody,
  verifyCarrier,
  parseVerifiedJson,
  validate({ body: carrierEventBody }),
  requireDatabase,
  carrierWebhook,
);
router.post(
  '/zendesk',
  rawBody,
  verifyZendesk,
  parseVerifiedJson,
  validate({ body: zendeskEventBody }),
  requireDatabase,
  zendeskWebhook,
);

// Brevo sends a password instead of a signature, so it is checked before the body
// is even read. Emails can be large; Vercel's own limit is 4.5 MB.
router.use('/brevo', verifyBrevo, express.json({ type: () => true, limit: '4mb' }));
router.post('/brevo/inbound', validate({ body: incomingEmailsBody }), requireDatabase, incomingEmails);
router.post('/brevo/events', validate({ body: deliveryEventBody }), requireDatabase, deliveryEvent);

export default router;
