import { Router } from 'express';
import { z } from 'zod';
import { getIncident, listIncidents } from '../controllers/handlers/incident.handler.js';
import { validate } from '../middleware/validate.js';
import { idParams, pageQuery } from '../validators/common.js';
import { incidentListQuery } from '../validators/incident.validator.js';

const router = Router();

router.get('/', validate({ query: incidentListQuery }), listIncidents);
router.get('/:id', validate({ params: idParams, query: z.strictObject(pageQuery) }), getIncident);

export default router;
