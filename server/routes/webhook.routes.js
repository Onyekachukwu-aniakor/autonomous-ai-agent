import { Router } from 'express';
import { notBuiltYet } from '../controllers/handlers/webhook.handler.js';
import { parseVerifiedJson, rawBody } from '../middleware/signature.js';
import { verifyCarrier } from '../middleware/verifyCarrier.js';
import { verifyZendesk } from '../middleware/verifyZendesk.js';

const router = Router();

router.post('/carrier', rawBody, verifyCarrier, parseVerifiedJson, notBuiltYet);
router.post('/zendesk', rawBody, verifyZendesk, parseVerifiedJson, notBuiltYet);

export default router;
