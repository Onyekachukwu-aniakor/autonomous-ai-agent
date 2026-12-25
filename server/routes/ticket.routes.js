import { Router } from 'express';
import { addNote, getTicket, listTickets, replyToTicket, setStatus } from '../controllers/handlers/ticket.handler.js';
import { validate } from '../middleware/validate.js';
import { idParams } from '../validators/common.js';
import { commentBody, statusBody, ticketListQuery } from '../validators/ticket.validator.js';

const router = Router();

router.get('/', validate({ query: ticketListQuery }), listTickets);
router.get('/:id', validate({ params: idParams }), getTicket);
router.post('/:id/replies', validate({ params: idParams, body: commentBody }), replyToTicket);
router.post('/:id/notes', validate({ params: idParams, body: commentBody }), addNote);
router.patch('/:id/status', validate({ params: idParams, body: statusBody }), setStatus);

export default router;
