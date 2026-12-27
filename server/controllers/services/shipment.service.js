import { AppError } from '../../config/errors.js';
import DelayCase from '../../models/DelayCase.js';
import Settings from '../../models/Settings.js';
import Shipment from '../../models/Shipment.js';
import { FINISHED_STATUSES, lateFilter } from '../policies/delayRules.js';
import { paginate } from './paginate.js';
import { shipmentFilter } from './search.service.js';

const withOwner = {
  path: 'order',
  select: 'orderNumber items.name totalPence customer',
  populate: { path: 'customer', select: 'firstName lastName email language' },
};

// The groups staff can choose between. Cancelled and returned parcels are only in "all".
async function makeGroups(now) {
  const { silentParcelHours } = await Settings.load();
  const late = lateFilter({ now, silentParcelHours });
  return {
    all: {},
    late,
    on_time: { status: { $nin: FINISHED_STATUSES }, $nor: [late] },
    delivered: { status: 'delivered' },
  };
}

// Parcels whose customer's data was deleted are left out.
const inGroup = (group, search = {}) => ({ $and: [{ erasedAt: null }, group, search] });

export async function countShipments(now = new Date()) {
  const groups = await makeGroups(now);
  const counts = await Promise.all(Object.values(groups).map((group) => Shipment.countDocuments(inGroup(group))));
  return Object.fromEntries(Object.keys(groups).map((name, i) => [name, counts[i]]));
}

export async function listShipments({ page, limit, group, search }, now = new Date()) {
  const [groups, matching] = await Promise.all([makeGroups(now), search ? shipmentFilter(search) : {}]);
  const [result, counts, late] = await Promise.all([
    paginate(Shipment, inGroup(groups[group], matching), { page, limit, populate: withOwner, select: '-events' }),
    countShipments(now),
    Shipment.distinct('_id', inGroup(groups.late, matching)),
  ]);
  const lateIds = new Set(late.map(String));
  return { ...result, counts, items: result.items.map((item) => ({ ...item, late: lateIds.has(String(item._id)) })) };
}

export async function getShipment(id, now = new Date()) {
  const groups = await makeGroups(now);
  const [shipment, late, delayCase] = await Promise.all([
    Shipment.findById(id).populate(withOwner).lean(),
    Shipment.exists({ $and: [{ _id: id }, groups.late] }),
    DelayCase.findOne({ shipment: id }).sort({ createdAt: -1, _id: -1 }).select('status stage cause closedReason ticketId investigation.summary firstNotifiedAt').lean(),
  ]);
  if (!shipment) throw new AppError(404, 'Parcel not found');
  return { shipment: { ...shipment, late: Boolean(late) }, case: delayCase };
}
