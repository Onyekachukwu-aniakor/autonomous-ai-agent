import * as orderService from '../services/order.service.js';
import { uploadOrders as upload } from '../services/orderUpload.service.js';

export async function addOrder(req, res) {
  const { created, ...saved } = await orderService.addOrder(req.valid.body);
  res.status(created ? 201 : 200).json(saved);
}

export async function uploadOrders(req, res) {
  res.json(await upload(req.valid.body));
}
