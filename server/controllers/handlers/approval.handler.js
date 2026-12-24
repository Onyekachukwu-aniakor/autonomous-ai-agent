import * as approvalService from '../services/approval.service.js';

export async function listApprovals(req, res) {
  res.json(await approvalService.listApprovals(req.valid.query));
}

export async function decideApproval(req, res) {
  const { params, body } = req.valid;
  res.json({ approval: await approvalService.decideApproval(params.id, body, req.user._id) });
}
