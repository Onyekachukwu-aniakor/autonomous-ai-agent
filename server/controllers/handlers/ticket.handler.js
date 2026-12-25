import * as desk from '../services/desk.service.js';

export async function listTickets(req, res) {
  res.json(await desk.listTickets(req.valid.query));
}

export async function getTicket(req, res) {
  res.json(await desk.getTicket(req.valid.params.id));
}

export async function replyToTicket(req, res) {
  res.json(await desk.replyToTicket(req.valid.params.id, req.valid.body, req.user._id));
}

export async function addNote(req, res) {
  res.json(await desk.addStaffNote(req.valid.params.id, req.valid.body, req.user._id));
}

export async function setStatus(req, res) {
  res.json(await desk.setTicketStatus(req.valid.params.id, req.valid.body.status));
}
