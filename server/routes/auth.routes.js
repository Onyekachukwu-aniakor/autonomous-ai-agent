import { Router } from 'express';
import { changePassword, getMe, login, logout } from '../controllers/handlers/auth.handler.js';
import { requireAuth } from '../middleware/auth.js';
import { requireDatabase } from '../middleware/database.js';
import { validate } from '../middleware/validate.js';
import { changePasswordSchema, loginSchema } from '../validators/auth.validator.js';

const router = Router();

router.post('/login', validate({ body: loginSchema }), requireDatabase, login);
router.post('/logout', logout);
router.get('/me', requireDatabase, requireAuth, getMe);
router.post('/password', requireDatabase, requireAuth, validate({ body: changePasswordSchema }), changePassword);

export default router;
