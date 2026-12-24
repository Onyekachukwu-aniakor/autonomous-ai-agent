import { AppError } from '../../config/errors.js';
import DelayCase from '../../models/DelayCase.js';
import Incident from '../../models/Incident.js';
import { caseSummary } from './case.service.js';
import { paginate } from './paginate.js';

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
