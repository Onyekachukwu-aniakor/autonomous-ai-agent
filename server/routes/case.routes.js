import { Router } from 'express';
import { getCase, listCases, takeOverCase } from '../controllers/handlers/case.handler.js';
import { validate } from '../middleware/validate.js';
import { caseListQuery } from '../validators/case.validator.js';
import { idParams } from '../validators/common.js';

const router = Router();

router.get('/', validate({ query: caseListQuery }), listCases);
router.get('/:id', validate({ params: idParams }), getCase);
router.post('/:id/take-over', validate({ params: idParams }), takeOverCase);

export default router;
