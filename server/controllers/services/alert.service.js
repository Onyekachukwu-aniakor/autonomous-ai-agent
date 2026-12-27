import { AppError } from '../../config/errors.js';
import Alert from '../../models/Alert.js';
import JobRun from '../../models/JobRun.js';
import { paginate } from './paginate.js';

export const CHECK_JOB = 'check-shipments';
// It runs every 30 minutes, so this is three missed in a row.
const SCHEDULE_LATE_MS = 95 * 60 * 1000;
const MAX_MESSAGE = 500;

// Never throws: a failing alert must not break the work that raised it.
export async function raiseAlert(type, message, key = type) {
  console.error(`Alert ${key}: ${message}`);
  const save = () =>
    Alert.updateOne(
      { key, status: 'open' },
      { $set: { type, message: message.slice(0, MAX_MESSAGE), lastSeenAt: new Date() }, $inc: { count: 1 } },
      { upsert: true, runValidators: true },
    );
  try {
    // Two at once can both try to create it. The second then finds the first.
    await save().catch((error) => (error.code === 11000 ? save() : Promise.reject(error)));
  } catch (error) {
    console.error('Saving an alert failed:', error);
  }
}

export async function clearAlert(key) {
  try {
    await Alert.updateOne({ key, status: 'open' }, { status: 'resolved', resolvedAt: new Date() });
  } catch (error) {
    console.error('Clearing an alert failed:', error);
  }
}

export const jobAlertKey = (name, { caseId, messageId } = {}) =>
  ['job_failed', name, caseId ?? messageId].filter(Boolean).join(':');

export async function recordCheckFinished() {
  await JobRun.updateOne({ _id: CHECK_JOB }, { lastFinishedAt: new Date() }, { upsert: true });
  await Promise.all([clearAlert('schedule_stopped'), clearAlert(jobAlertKey(CHECK_JOB))]);
}

// A stopped schedule cannot report itself, so this runs whenever anyone asks.
async function checkSchedule(now) {
  const run = await JobRun.findById(CHECK_JOB).lean();
  if (run && now - run.lastFinishedAt < SCHEDULE_LATE_MS) return;
  const since = run ? `since ${run.lastFinishedAt.toISOString()}` : 'yet';
  await raiseAlert('schedule_stopped', `The parcel check has not finished ${since}. It should run every 30 minutes.`);
}

export async function listAlerts({ page, limit, status }) {
  await checkSchedule(new Date());
  return paginate(Alert, { status }, { page, limit, populate: { path: 'resolvedBy', select: 'name' } });
}

// Public, so it names the kinds of problem and nothing else.
export async function openProblems() {
  await checkSchedule(new Date());
  return (await Alert.distinct('type', { status: 'open' })).sort();
}

export async function resolveAlert(id, userId) {
  const alert = await Alert.findOneAndUpdate(
    { _id: id, status: 'open' },
    { status: 'resolved', resolvedAt: new Date(), resolvedBy: userId },
    { returnDocument: 'after' },
  ).lean();
  if (alert) return alert;
  if (await Alert.exists({ _id: id })) throw new AppError(409, 'This alert is already resolved');
  throw new AppError(404, 'Alert not found');
}
