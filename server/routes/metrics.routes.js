import { Router } from 'express';
import { getDashboard, getMetrics, getWaiting } from '../controllers/handlers/metrics.handler.js';
import { validate } from '../middleware/validate.js';
import { metricsQuery } from '../validators/metrics.validator.js';

const router = Router();

router.get('/', validate({ query: metricsQuery }), getMetrics);
router.get('/waiting', getWaiting);
router.get('/dashboard', getDashboard);

export default router;
