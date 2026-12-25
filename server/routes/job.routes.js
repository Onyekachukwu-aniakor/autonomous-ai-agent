import { Router } from 'express';
import { checkShipments, jobFailed, runInvestigation, runSendMessage, runUpdateTicket } from '../controllers/handlers/job.handler.js';
import { requireDatabase } from '../middleware/database.js';
import { parseVerifiedJson, rawBody } from '../middleware/signature.js';
import { validate } from '../middleware/validate.js';
import { verifyQstash } from '../middleware/verifyQstash.js';
import { checkShipmentsBody, failedJobBody, investigateCaseBody, sendMessageBody, updateTicketBody } from '../validators/job.validator.js';

const router = Router();

// Every job route sits behind the QStash check, including ones added later.
router.use(rawBody, verifyQstash, parseVerifiedJson, requireDatabase);
router.post('/check-shipments', validate({ body: checkShipmentsBody }), checkShipments);
router.post('/investigate-case', validate({ body: investigateCaseBody }), runInvestigation);
router.post('/send-message', validate({ body: sendMessageBody }), runSendMessage);
router.post('/update-ticket', validate({ body: updateTicketBody }), runUpdateTicket);
router.post('/failed', validate({ body: failedJobBody }), jobFailed);

export default router;
