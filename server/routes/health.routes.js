import { Router } from 'express';
import { getHealth } from '../controllers/handlers/health.handler.js';

const router = Router();

router.get('/', getHealth);

export default router;
