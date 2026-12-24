import * as orderService from '../services/order.service.js';

export async function addOrder(req, res) {
  const { created, ...saved } = await orderService.addOrder(req.valid.body);
  res.status(created ? 201 : 200).json(saved);
}
