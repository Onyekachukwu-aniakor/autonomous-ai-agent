import * as customerService from '../services/customer.service.js';
import { eraseCustomer } from '../services/privacy.service.js';

export async function listCustomers(req, res) {
  res.json(await customerService.listCustomers(req.valid.query));
}

export async function getCustomer(req, res) {
  res.json(await customerService.getCustomer(req.valid.params.id));
}

export async function updateCustomer(req, res) {
  res.json(await customerService.updateCustomer(req.valid.params.id, req.valid.body, req.user._id));
}

export async function deleteCustomerData(req, res) {
  const { id } = req.valid.params;
  await eraseCustomer(id, req.user._id);
  res.json(await customerService.getCustomer(id));
}
