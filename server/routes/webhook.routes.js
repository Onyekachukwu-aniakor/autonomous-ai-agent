import { Router } from 'express';
import { carrierWebhook, zendeskWebhook } from '../controllers/handlers/webhook.handler.js';
import { requireDatabase } from '../middleware/database.js';
import { parseVerifiedJson, rawBody } from '../middleware/signature.js';
import { validate } from '../middleware/validate.js';
import { verifyCarrier } from '../middleware/verifyCarrier.js';
import { verifyZendesk } from '../middleware/verifyZendesk.js';
import { carrierEventBody } from '../validators/webhook.validator.js';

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
router.post('/zendesk', rawBody, verifyZendesk, parseVerifiedJson, zendeskWebhook);

export default router;
