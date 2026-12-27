import * as dashboardService from '../services/dashboard.service.js';
import * as metricsService from '../services/metrics.service.js';

export async function getMetrics(req, res) {
  res.json(await metricsService.getMetrics(req.valid.query));
}

export async function getWaiting(req, res) {
  res.json(await metricsService.getWaiting());
}

export async function getAutomation(req, res) {
  res.json(await metricsService.getAutomation());
}

export async function getDashboard(req, res) {
  res.json(await dashboardService.getDashboard());
}
