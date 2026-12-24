import * as caseService from '../services/case.service.js';

export async function listCases(req, res) {
  res.json(await caseService.listCases(req.valid.query));
}

export async function getCase(req, res) {
  res.json(await caseService.getCase(req.valid.params.id));
}
