import { api, call } from './client.js';

// Without `save` the server only checks the rows. Saving many takes a while.
export const uploadOrders = (rows, save) => call(api.post('/orders/upload', { rows, save }, { timeout: 180_000 }));
