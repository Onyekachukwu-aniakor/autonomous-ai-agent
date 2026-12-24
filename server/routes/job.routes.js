import { Router } from 'express';
import { checkShipments } from '../controllers/handlers/job.handler.js';
import { requireDatabase } from '../middleware/database.js';
import { parseVerifiedJson, rawBody } from '../middleware/signature.js';
import { validate } from '../middleware/validate.js';
import { verifyQstash } from '../middleware/verifyQstash.js';
import { checkShipmentsBody } from '../validators/job.validator.js';

const router = Router();

// Every job route sits behind the QStash check, including ones added later.
router.use(rawBody, verifyQstash, parseVerifiedJson, requireDatabase);
router.post('/check-shipments', validate({ body: checkShipmentsBody }), checkShipments);

export default router;
