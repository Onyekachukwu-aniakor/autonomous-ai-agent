import AgentRun from '../../models/AgentRun.js';
import DelayCase from '../../models/DelayCase.js';
import JobRun from '../../models/JobRun.js';
import Outbox from '../../models/Outbox.js';
import { localDate } from '../policies/delayRules.js';
import { CHECK_JOB } from './alert.service.js';
import { countOutcomes } from './metrics.service.js';
import { countShipments } from './shipment.service.js';

const ZONE = 'Europe/London';
const DAY = 24 * 60 * 60 * 1000;
const DAYS = 14;
const RESULT_DAYS = 30;
const LATEST = 5;

// The last 14 days, oldest first. Steps between calendar days, because the clocks
// change twice a year.
function lastDays(now) {
  const today = Date.parse(localDate(now, ZONE));
  return Array.from({ length: DAYS }, (_, i) => new Date(today - (DAYS - 1 - i) * DAY).toISOString().slice(0, 10));
}

async function lateParcels(now) {
  const days = lastDays(now);
  const groups = await DelayCase.aggregate([
    { $match: { createdAt: { $gte: new Date(now - (DAYS + 1) * DAY) } } },
    { $group: { _id: { day: { $dateToString: { date: '$createdAt', format: '%Y-%m-%d', timezone: ZONE } }, cause: '$cause' }, count: { $sum: 1 } } },
  ]);
  const shown = groups.filter(({ _id }) => days.includes(_id.day));
  const total = (key, value) => shown.filter(({ _id }) => _id[key] === value).reduce((sum, { count }) => sum + count, 0);
  return {
    days: days.map((day) => ({ day, count: total('day', day) })),
    causes: [...new Set(shown.map(({ _id }) => _id.cause))].map((cause) => ({ cause, count: total('cause', cause) })).sort((a, b) => b.count - a.count || a.cause.localeCompare(b.cause)),
  };
}

// The agent's own work since midnight in London, newest first.
async function workToday(now) {
  const today = localDate(now, ZONE);
  const newest = (Model, field, filter = {}) =>
    Model.find({ ...filter, [field]: { $gte: new Date(now - DAY - 60 * 60 * 1000) } }).sort({ [field]: -1 }).limit(LATEST);
  const order = { path: 'order', select: 'orderNumber' };
  const delayCase = { path: 'delayCase', select: 'order', populate: order };

  const [found, wrote, sent, closed] = await Promise.all([
    newest(DelayCase, 'createdAt').select('createdAt order').populate(order).lean(),
    newest(AgentRun, 'finishedAt', { status: 'completed' }).select('finishedAt delayCase').populate(delayCase).lean(),
    newest(Outbox, 'sentAt', { action: 'public_reply', status: 'sent' }).select('sentAt delayCase').populate(delayCase).lean(),
    newest(DelayCase, 'closedAt', { closedReason: { $nin: ['solved_by_staff', 'data_deleted'] } }).select('closedAt order').populate(order).lean(),
  ]);
  const event = (type, at, item) => ({ type, at, caseId: item?._id, orderNumber: item?.order?.orderNumber });
  return [
    ...found.map((item) => event('found', item.createdAt, item)),
    ...wrote.map((run) => event('investigated', run.finishedAt, run.delayCase)),
    ...sent.map((message) => event('sent', message.sentAt, message.delayCase)),
    ...closed.map((item) => event('closed', item.closedAt, item)),
  ]
    .filter(({ at, orderNumber }) => orderNumber && localDate(at, ZONE) === today)
    .sort((a, b) => b.at - a.at)
    .slice(0, LATEST);
}

export async function getDashboard(now = new Date()) {
  const [check, parcels, late, cases, today] = await Promise.all([
    JobRun.findById(CHECK_JOB).lean(),
    countShipments(now),
    lateParcels(now),
    countOutcomes(RESULT_DAYS),
    workToday(now),
  ]);
  return { lastCheckAt: check?.lastFinishedAt ?? null, parcels, ...late, cases, today };
}
