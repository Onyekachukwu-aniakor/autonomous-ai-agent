import * as metricsService from '../services/metrics.service.js';

export async function getMetrics(req, res) {
  res.json(await metricsService.getMetrics(req.valid.query));
}

export async function getWaiting(req, res) {
  res.json(await metricsService.getWaiting());
}
