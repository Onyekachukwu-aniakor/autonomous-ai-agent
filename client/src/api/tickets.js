import { api } from './client.js';

const call = async (request) => (await request).data;

export const listTickets = (params) => call(api.get('/tickets', { params }));
export const getTicket = (id) => call(api.get(`/tickets/${id}`));
export const sendReply = (id, body) => call(api.post(`/tickets/${id}/replies`, body));
export const addNote = (id, body) => call(api.post(`/tickets/${id}/notes`, body));
export const setStatus = (id, status) => call(api.patch(`/tickets/${id}/status`, { status }));
