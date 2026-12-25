import { Router } from 'express';
import { addOrder, uploadOrders } from '../controllers/handlers/order.handler.js';
import { requireRole } from '../middleware/role.js';
import { validate } from '../middleware/validate.js';
import { newOrderBody, orderUploadBody } from '../validators/order.validator.js';

const router = Router();

router.post('/', requireRole('admin'), validate({ body: newOrderBody }), addOrder);
router.post('/upload', requireRole('admin'), validate({ body: orderUploadBody }), uploadOrders);

export default router;
