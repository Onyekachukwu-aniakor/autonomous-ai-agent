import * as incidentService from '../services/incident.service.js';

export async function listIncidents(req, res) {
  res.json(await incidentService.listIncidents(req.valid.query));
}

export async function getIncident(req, res) {
  res.json(await incidentService.getIncident(req.valid.params.id, req.valid.query));
}
