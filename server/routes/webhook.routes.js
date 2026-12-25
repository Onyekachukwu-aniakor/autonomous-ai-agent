import { Router } from 'express';
import { carrierWebhook, emailWebhook, zendeskWebhook } from '../controllers/handlers/webhook.handler.js';
import { requireDatabase } from '../middleware/database.js';
import { parseVerifiedJson, rawBody } from '../middleware/signature.js';
import { validate } from '../middleware/validate.js';
import { verifyCarrier } from '../middleware/verifyCarrier.js';
import { verifyResend } from '../middleware/verifyResend.js';
import { verifyZendesk } from '../middleware/verifyZendesk.js';
import { carrierEventBody, emailEventBody, zendeskEventBody } from '../validators/webhook.validator.js';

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

router.post(
  '/resend',
  rawBody,
  verifyResend,
  parseVerifiedJson,
  validate({ body: emailEventBody }),
  requireDatabase,
  emailWebhook,
);

export default router;
