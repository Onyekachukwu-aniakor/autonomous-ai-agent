import { AppError } from '../../config/errors.js';
import Approval from '../../models/Approval.js';
import DelayCase from '../../models/DelayCase.js';
import { caseSummary } from './case.service.js';
import { paginate } from './paginate.js';

// Oldest first, because those customers have waited longest.
export function listApprovals({ page, limit, status }) {
  return paginate(Approval, { status }, {
    page,
    limit,
    sort: { createdAt: 1, _id: 1 },
    populate: [
      { path: 'delayCase', select: 'stage delayReason cause customer order shipment', populate: caseSummary },
      { path: 'decidedBy', select: 'name' },
    ],
  });
}

// Records the decision only. Phase 8 resumes the paused agent run from here;
// an edited message must still pass the send gate.
export async function decideApproval(id, { decision, editedText }, userId) {
  const approval = await Approval.findById(id);
  if (!approval) throw new AppError(404, 'Approval not found');

  const changes = { status: decision, decidedBy: userId, decidedAt: new Date() };
  // Text that matches the draft counts as approved unchanged.
  if (editedText && editedText !== approval.draft.trim()) changes.editedText = editedText;

  // Matching on "pending" lets only one of two simultaneous decisions through.
  const decided = await Approval.findOneAndUpdate(
    { _id: id, status: 'pending' },
    { $set: changes },
    { returnDocument: 'after', runValidators: true },
  ).lean();
  if (!decided) throw new AppError(409, 'Someone has already decided this approval');

  // After a rejection staff take over, and the agent sends nothing more.
  if (decision === 'rejected') {
    await DelayCase.updateOne({ _id: decided.delayCase, status: 'open' }, { stage: 'with_staff' });
  }
  return decided;
}
