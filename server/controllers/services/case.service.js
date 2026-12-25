import { AppError } from '../../config/errors.js';
import AgentRun from '../../models/AgentRun.js';
import Approval from '../../models/Approval.js';
import DelayCase from '../../models/DelayCase.js';
import Outbox from '../../models/Outbox.js';
import { paginate } from './paginate.js';
import { caseFilter } from './search.service.js';

// Enough to recognise a case in a list. Full details come from getCase.
export const caseSummary = [
  { path: 'customer', select: 'firstName lastName' },
  { path: 'order', select: 'orderNumber totalPence currency' },
  { path: 'shipment', select: 'carrier trackingNumber status promisedDate etaDate lastScanAt' },
];

export async function listCases({ page, limit, search, ...filter }) {
  return paginate(DelayCase, { ...filter, ...(search && (await caseFilter(search))) }, { page, limit, populate: caseSummary });
}

export async function getCase(id) {
  const [delayCase, approvals, runs, actions] = await Promise.all([
    DelayCase.findById(id).populate(['customer', 'order', 'shipment', 'incident']).lean(),
    Approval.find({ delayCase: id }).sort({ createdAt: -1 }).populate('decidedBy', 'name').lean(),
    AgentRun.find({ delayCase: id }).sort({ createdAt: -1 }).lean(),
    Outbox.find({ delayCase: id }).sort({ createdAt: -1 }).lean(),
  ]);
  if (!delayCase) throw new AppError(404, 'Case not found');
  return { case: delayCase, approvals, runs, actions };
}
