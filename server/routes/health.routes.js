import { Router } from 'express';
import { getHealth, getMonitor } from '../controllers/handlers/health.handler.js';
import { requireDatabase } from '../middleware/database.js';

const router = Router();

router.get('/', getHealth);
router.get('/monitor', requireDatabase, getMonitor);

export default router;
