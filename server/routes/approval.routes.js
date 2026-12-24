import { Router } from 'express';
import { decideApproval, listApprovals } from '../controllers/handlers/approval.handler.js';
import { validate } from '../middleware/validate.js';
import { approvalListQuery, decisionBody } from '../validators/approval.validator.js';
import { idParams } from '../validators/common.js';

const router = Router();

router.get('/', validate({ query: approvalListQuery }), listApprovals);
router.post('/:id/decision', validate({ params: idParams, body: decisionBody }), decideApproval);

export default router;
