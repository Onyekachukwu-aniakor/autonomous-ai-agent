import { api, call } from './client.js';

export const listShipments = (params) => call(api.get('/shipments', { params }));
export const getShipment = (id) => call(api.get(`/shipments/${id}`));
