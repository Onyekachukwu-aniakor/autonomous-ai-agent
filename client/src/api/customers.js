import { api, call } from './client.js';

export const listCustomers = (params) => call(api.get('/customers', { params }));
export const getCustomer = (id) => call(api.get(`/customers/${id}`));
export const deleteCustomerData = (id) => call(api.delete(`/customers/${id}`));
export const updateCustomer = (id, changes) => call(api.patch(`/customers/${id}`, changes));
