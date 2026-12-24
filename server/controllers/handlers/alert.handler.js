import * as alertService from '../services/alert.service.js';

export async function listAlerts(req, res) {
  res.json(await alertService.listAlerts(req.valid.query));
}

export async function resolveAlert(req, res) {
  res.json({ alert: await alertService.resolveAlert(req.valid.params.id, req.user._id) });
}
