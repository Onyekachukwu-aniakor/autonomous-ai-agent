import { Router } from 'express';
import { notBuiltYet } from '../controllers/handlers/job.handler.js';
import { parseVerifiedJson, rawBody } from '../middleware/signature.js';
import { verifyQstash } from '../middleware/verifyQstash.js';

const router = Router();

// Every job route sits behind the QStash check, including ones added later.
router.use(rawBody, verifyQstash, parseVerifiedJson);
router.post('/{*job}', notBuiltYet);

export default router;
