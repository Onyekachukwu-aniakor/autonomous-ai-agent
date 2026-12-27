import { Router } from 'express';
import { getShipment, listShipments } from '../controllers/handlers/shipment.handler.js';
import { validate } from '../middleware/validate.js';
import { idParams } from '../validators/common.js';
import { shipmentListQuery } from '../validators/shipment.validator.js';

const router = Router();

router.get('/', validate({ query: shipmentListQuery }), listShipments);
router.get('/:id', validate({ params: idParams }), getShipment);

export default router;
