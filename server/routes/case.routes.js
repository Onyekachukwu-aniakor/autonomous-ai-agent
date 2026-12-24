import { Router } from 'express';
import { getCase, listCases } from '../controllers/handlers/case.handler.js';
import { validate } from '../middleware/validate.js';
import { caseListQuery } from '../validators/case.validator.js';
import { idParams } from '../validators/common.js';

const router = Router();

router.get('/', validate({ query: caseListQuery }), listCases);
router.get('/:id', validate({ params: idParams }), getCase);

export default router;
