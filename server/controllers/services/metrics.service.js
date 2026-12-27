import AgentRun from '../../models/AgentRun.js';
import Approval from '../../models/Approval.js';
import DelayCase from '../../models/DelayCase.js';
import Outbox from '../../models/Outbox.js';
import Settings from '../../models/Settings.js';
import Ticket from '../../models/Ticket.js';
import { CLEAR_CAUSES } from '../../models/constants.js';
import { email } from '../integrations/email/index.js';
import { openProblems } from './alert.service.js';
import { countToday } from './automation.service.js';

const DAY = 24 * 60 * 60 * 1000;

// What needs someone's attention now, shown on every page.
export async function getWaiting() {
  const [approvals, tickets, problems, { offSwitch }] = await Promise.all([
    Approval.countDocuments({ status: 'pending' }),
    Ticket.countDocuments({ status: 'open' }),
    openProblems(),
    Settings.load(),
  ]);
  return { approvals, tickets, problems: problems.length, offSwitch, emailMode: email.mode };
}

// The success measure: was each late customer told before they contacted us?
const told = { $gt: ['$firstNotifiedAt', null] };
const contacted = { $gt: ['$customerContactedAt', null] };
const OUTCOME = {
  $switch: {
    branches: [
      { case: { $and: [told, { $or: [{ $not: contacted }, { $lt: ['$firstNotifiedAt', '$customerContactedAt'] }] }] }, then: 'toldFirst' },
      { case: contacted, then: 'contactedFirst' },
      { case: { $eq: ['$status', 'open'] }, then: 'waiting' },
      // Nothing should be sent about these, so they are not counted.
      { case: { $in: ['$closedReason', ['cancelled', 'returned', 'data_deleted']] }, then: 'notNeeded' },
    ],
    default: 'neverTold',
  },
};

async function countBy(Model, match, by, names) {
  const groups = await Model.aggregate([{ $match: match }, { $group: { _id: by, count: { $sum: 1 } } }]);
  const counts = Object.fromEntries(groups.map(({ _id, count }) => [_id, count]));
  return Object.fromEntries(names.map((name) => [name, counts[name] ?? 0]));
}

const countDecisions = (match) =>
  countBy(
    Approval,
    { status: { $in: ['approved', 'rejected'] }, ...match },
    { $cond: [{ $eq: ['$status', 'rejected'] }, 'rejected', { $cond: [{ $gt: ['$editedText', null] }, 'edited', 'unchanged'] }] },
    ['unchanged', 'edited', 'rejected'],
  );

async function agentUse(match) {
  const [total] = await AgentRun.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        runs: { $sum: 1 },
        costUsd: { $sum: '$costUsd' },
        cases: { $addToSet: '$delayCase' },
        // A completed run with an error had to manage without Claude.
        backup: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'completed'] }, { $gt: ['$error', null] }] }, 1, 0] } },
        failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
      },
    },
    { $project: { _id: 0, runs: 1, costUsd: 1, backup: 1, failed: 1, cases: { $size: '$cases' } } },
  ]);
  return total ?? { runs: 0, costUsd: 0, backup: 0, failed: 0, cases: 0 };
}

// Without `days`, these cover everything so far.
const since = (days) => (field) => (days ? { [field]: { $gte: new Date(Date.now() - days * DAY) } } : {});

export const countOutcomes = (days) =>
  countBy(DelayCase, since(days)('createdAt'), OUTCOME, ['toldFirst', 'contactedFirst', 'neverTold', 'waiting', 'notNeeded']);

export async function getMetrics({ days }) {
  const during = since(days);
  const sent = { action: 'public_reply', status: 'sent', ...during('sentAt') };
  const [cases, decisions, allDecisions, messages, automatic, agent] = await Promise.all([
    countOutcomes(days),
    countDecisions(during('decidedAt')),
    countDecisions({}), // the £150 review looks at the whole pilot
    Outbox.countDocuments(sent),
    Outbox.countDocuments({ ...sent, automatic: true }),
    agentUse(during('createdAt')),
  ]);
  return { cases, decisions, allDecisions, messages, automatic, agent };
}

// What an admin looks at before letting a kind of delay go out without approval.
export async function getAutomation() {
  const [decisions, today, ...causes] = await Promise.all([countDecisions({}), countToday(), ...CLEAR_CAUSES.map((cause) => countDecisions({ cause }))]);
  return { decisions, today, causes: Object.fromEntries(CLEAR_CAUSES.map((cause, i) => [cause, causes[i]])) };
}
