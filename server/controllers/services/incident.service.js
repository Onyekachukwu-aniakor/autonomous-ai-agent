import { AppError } from '../../config/errors.js';
import DelayCase from '../../models/DelayCase.js';
import Incident from '../../models/Incident.js';
import { SHARED_CAUSES } from '../policies/causeRules.js';
import { caseSummary } from './case.service.js';
import { paginate } from './paginate.js';

const HOUR = 60 * 60 * 1000;

export function listIncidents({ page, limit, ...filter }) {
  return paginate(Incident, filter, { page, limit });
}

// The cases are paged, because a large incident can affect many parcels.
export async function getIncident(id, { page, limit }) {
  const [incident, cases] = await Promise.all([
    Incident.findById(id).lean(),
    paginate(DelayCase, { incident: id }, { page, limit, populate: caseSummary }),
  ]);
  if (!incident) throw new AppError(404, 'Incident not found');
  return { incident, cases };
}

async function openIncident(key) {
  try {
    return await Incident.create(key);
  } catch (error) {
    if (error.code !== 11000) throw error;
    return Incident.findOne({ ...key, status: 'open' }); // another request opened it first
  }
}

// Call after the case is saved, so that when several arrive together the last
// one always counts them all.
export async function joinIncident(delayCase, { incidentMinParcels, incidentWindowHours }, now) {
  const { carrier, causeLocation: location, cause } = delayCase;
  if (delayCase.incident || !location || !SHARED_CAUSES.includes(cause)) return;

  const recentCases = {
    status: 'open',
    carrier,
    causeLocation: location,
    cause,
    createdAt: { $gte: new Date(now.getTime() - incidentWindowHours * HOUR) },
  };
  const key = { carrier, location, cause };

  let incident = await Incident.findOne({ ...key, status: 'open' });
  if (!incident) {
    if ((await DelayCase.countDocuments(recentCases)) < incidentMinParcels) return;
    incident = await openIncident(key);
    if (!incident) return; // opened and closed in between; the next check tries again
  }
  await DelayCase.updateMany(
    { incident: null, status: 'open', $or: [{ _id: delayCase._id }, recentCases] },
    { incident: incident._id },
  );
}

export async function closeIncidentIfEmpty(incidentId, now) {
  if (!incidentId || (await DelayCase.exists({ incident: incidentId, status: 'open' }))) return;
  await Incident.updateOne({ _id: incidentId, status: 'open' }, { status: 'closed', closedAt: now });
}
