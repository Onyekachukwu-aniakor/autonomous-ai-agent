import { Router } from 'express';
import { getSettings, updateSettings } from '../controllers/handlers/settings.handler.js';
import { requireRole } from '../middleware/role.js';
import { validate } from '../middleware/validate.js';
import { settingsBody } from '../validators/settings.validator.js';

const router = Router();

router.get('/', getSettings);
router.patch('/', requireRole('admin'), validate({ body: settingsBody }), updateSettings);

export default router;
