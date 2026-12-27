import * as shipmentService from '../services/shipment.service.js';

export async function listShipments(req, res) {
  res.json(await shipmentService.listShipments(req.valid.query));
}

export async function getShipment(req, res) {
  res.json(await shipmentService.getShipment(req.valid.params.id));
}
