import { Router } from 'express';
import { getCustomer, listCustomers, updateCustomer } from '../controllers/handlers/customer.handler.js';
import { validate } from '../middleware/validate.js';
import { idParams } from '../validators/common.js';
import { customerChanges, customerListQuery } from '../validators/customer.validator.js';

const router = Router();

router.get('/', validate({ query: customerListQuery }), listCustomers);
router.get('/:id', validate({ params: idParams }), getCustomer);
router.patch('/:id', validate({ params: idParams, body: customerChanges }), updateCustomer);

export default router;
