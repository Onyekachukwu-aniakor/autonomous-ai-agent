import * as caseService from '../services/case.service.js';
import * as desk from '../services/desk.service.js';

export async function listCases(req, res) {
  res.json(await caseService.listCases(req.valid.query));
}

export async function getCase(req, res) {
  res.json(await caseService.getCase(req.valid.params.id));
}

export async function takeOverCase(req, res) {
  res.json(await desk.takeOverCase(req.valid.params.id));
}
