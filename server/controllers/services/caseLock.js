import { AppError } from '../../config/errors.js';
import DelayCase from '../../models/DelayCase.js';

const LOCK_MS = 330_000; // longer than Vercel lets a request run

// One piece of ticket or email work at a time per case, so that two jobs cannot both
// open a ticket or both send. A lock left by a crash runs out by itself.
export async function withCaseLock(caseId, work) {
  const now = new Date();
  const locked = await DelayCase.findOneAndUpdate(
    { _id: caseId, $or: [{ lockedUntil: null }, { lockedUntil: { $lt: now } }] },
    { lockedUntil: new Date(now.getTime() + LOCK_MS) },
  ).lean();
  if (!locked) throw new AppError(503, 'Something else is working on this case'); // QStash tries again
  try {
    return await work(locked);
  } finally {
    await DelayCase.updateOne({ _id: caseId }, { $unset: { lockedUntil: 1 } });
  }
}
