import { Router } from 'express';
import { createUser, listUsers, updateUser } from '../controllers/handlers/user.handler.js';
import { requireRole } from '../middleware/role.js';
import { validate } from '../middleware/validate.js';
import { idParams } from '../validators/common.js';
import { newUserSchema, updateUserSchema } from '../validators/user.validator.js';

const router = Router();

router.use(requireRole('admin'));
router.get('/', listUsers);
router.post('/', validate({ body: newUserSchema }), createUser);
router.patch('/:id', validate({ params: idParams, body: updateUserSchema }), updateUser);

export default router;
