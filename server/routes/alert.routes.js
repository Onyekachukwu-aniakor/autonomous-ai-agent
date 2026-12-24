import { Router } from 'express';
import { listAlerts, resolveAlert } from '../controllers/handlers/alert.handler.js';
import { validate } from '../middleware/validate.js';
import { alertListQuery } from '../validators/alert.validator.js';
import { idParams } from '../validators/common.js';

const router = Router();

router.get('/', validate({ query: alertListQuery }), listAlerts);
router.post('/:id/resolve', validate({ params: idParams }), resolveAlert);

export default router;
