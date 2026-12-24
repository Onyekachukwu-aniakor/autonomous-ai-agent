import { Router } from 'express';
import { addOrder } from '../controllers/handlers/order.handler.js';
import { requireRole } from '../middleware/role.js';
import { validate } from '../middleware/validate.js';
import { newOrderBody } from '../validators/order.validator.js';

const router = Router();

router.post('/', requireRole('admin'), validate({ body: newOrderBody }), addOrder);

export default router;
