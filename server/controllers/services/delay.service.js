import { createHash } from 'node:crypto';
import DelayCase from '../../models/DelayCase.js';
import Settings from '../../models/Settings.js';
import Shipment from '../../models/Shipment.js';
import { carrierOf } from '../integrations/carrier/index.js';
import { findCause } from '../policies/causeRules.js';
import { FINISHED_STATUSES, findDelay, localDate } from '../policies/delayRules.js';
import { clearAlert, raiseAlert } from './alert.service.js';
import { closeCase, withdrawApprovals } from './closing.service.js';
import { queueFinalMessage } from './followUp.service.js';
import { joinIncident } from './incident.service.js';
import { queueInvestigations } from './investigation.service.js';

const PAGE_SIZE = 50;
const AT_ONCE = 5; // polite to the carrier, and well inside Vercel's time limit

async function getTracking(shipment) {
  try {
    return await carrierOf(shipment).getTracking(shipment.trackingNumber, shipment.courier);
  } catch (error) {
    error.fromCarrier = true;
    // Buying more parcels is the only cure, so staff clear that alert themselves.
    await raiseAlert('carrier_down', `Parcel tracking is not working: ${error.message}`, error.quota ? 'carrier_down:quota' : 'carrier_down');
    throw error;
  }
}

// Copies the carrier's current data onto our shipment. Reading the latest state,
// instead of trusting a webhook's contents, means late or out-of-order webhooks
// cannot undo newer information.
async function syncShipment(id) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const shipment = await Shipment.findById(id);
    const tracking = await getTracking(shipment);
    if (!tracking) return shipment; // not scanned by the carrier yet

    const { status, etaDate, lastScanAt, lastLocation, events } = tracking;
    const etaChanged = etaDate !== (shipment.etaDate ?? null);

    // Matching updatedAt makes simultaneous checks take turns, so one ETA change
    // raises etaVersion once.
    const saved = await Shipment.findOneAndUpdate(
      { _id: id, updatedAt: shipment.updatedAt },
      {
        $set: { status, etaDate, lastScanAt, lastLocation, events },
        $inc: { etaVersion: etaChanged ? 1 : 0 },
      },
      { returnDocument: 'after', runValidators: true },
    );
    if (saved) return saved;
  }
  throw new Error(`Shipment ${id} kept changing while it was being checked`);
}

// Identifies what an investigation is based on. A new key means the old findings
// and draft are out of date. That includes a draft naming a day that has gone by.
function makeFactsKey({ etaVersion, etaDate }, delayReason, { causeEventIds }, today) {
  const facts = [etaVersion, delayReason, causeEventIds, ...(etaDate && etaDate < today ? ['eta_passed'] : [])];
  return createHash('sha256').update(JSON.stringify(facts)).digest('hex').slice(0, 16);
}

const NOT_SENT_YET = ['investigated', 'awaiting_approval', 'ready_to_send'];

// Must the agent look again? Once told, a customer hears again only about a new ETA.
const isOutdated = ({ stage, factsKey, notifiedEtaVersion }, newKey, etaVersion) =>
  stage === 'notified' ? etaVersion > (notifiedEtaVersion ?? 0) : NOT_SENT_YET.includes(stage) && factsKey !== newKey;

async function openCase(shipment, values) {
  // If staff solved the last case, do not reopen it for the same delay.
  const previous = await DelayCase.findOne({ shipment: shipment._id }).sort({ createdAt: -1, _id: -1 });
  if (previous?.closedReason === 'solved_by_staff' && previous.etaVersion === shipment.etaVersion) {
    return null;
  }
  try {
    return await DelayCase.create({
      ...values,
      shipment: shipment._id,
      order: shipment.order._id,
      customer: shipment.order.customer._id,
      carrier: shipment.carrier,
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    return null; // a simultaneous check opened it
  }
}

// Returns null while the customer is still owed a final message.
function closingReason(delayCase, status) {
  if (status === 'cancelled' || status === 'returned') return status;
  if (delayCase.firstNotifiedAt && delayCase.stage !== 'with_staff') return null;
  if (status === 'delivered') return delayCase.firstNotifiedAt ? 'delivered' : 'delivered_before_contact';
  return 'back_on_track';
}

// The parcel is no longer late, but the customer was told it was, so the case
// stays open for the final message. An update still in progress is now wrong.
async function dropUnsentUpdate(delayCase) {
  const { modifiedCount } = await DelayCase.updateOne(
    { _id: delayCase._id, status: 'open', stage: { $nin: ['notified', 'with_staff'] } },
    { stage: 'notified' },
  );
  if (modifiedCount) await withdrawApprovals(delayCase._id);
  return modifiedCount === 1;
}

// Safe to run at any time and as often as needed: it compares the parcel with
// our records and only makes the change that is missing.
export async function checkShipment(id, { settings, now = new Date() } = {}) {
  settings ??= await Settings.load();
  const shipment = await syncShipment(id);
  await shipment.populate({ path: 'order', populate: 'customer' });

  const { timeZone } = shipment.order.customer;
  const delayReason = findDelay(shipment, {
    now,
    timeZone,
    silentParcelHours: settings.silentParcelHours,
  });
  let delayCase = await DelayCase.findOne({ shipment: id, status: 'open' });

  if (!delayReason) {
    const reason = delayCase && closingReason(delayCase, shipment.status);
    if (reason) return (await closeCase(delayCase._id, reason, now)) ? 'closed' : 'unchanged';
    if (!delayCase) return 'unchanged';
    const dropped = await dropUnsentUpdate(delayCase);
    await queueFinalMessage(delayCase, shipment, localDate(now, timeZone));
    return dropped ? 'updated' : 'unchanged';
  }

  const { etaVersion } = shipment;
  const cause = findCause(shipment.events);
  const factsKey = makeFactsKey(shipment, delayReason, cause, localDate(now, timeZone));
  let result = 'unchanged';

  if (!delayCase) {
    delayCase = await openCase(shipment, { delayReason, etaVersion, factsKey, ...cause });
    if (!delayCase) return 'unchanged';
    result = 'opened';
  } else {
    const outdated = isOutdated(delayCase, factsKey, etaVersion);
    if (outdated) delayCase.stage = 'detected';
    // Once investigated, the cause belongs to the agent or to staff.
    const canReviseCause = delayCase.stage === 'detected' && !delayCase.incident;
    delayCase.set({ delayReason, etaVersion, factsKey, ...(canReviseCause && cause) });
    if (delayCase.isModified()) {
      await delayCase.save();
      if (outdated) await withdrawApprovals(delayCase._id);
      result = 'updated';
    }
  }

  await joinIncident(delayCase, settings, now);
  return result;
}

// Checks one page of parcels. `next` is where the following page starts.
export async function checkShipmentPage(after) {
  const settings = await Settings.load();
  const withOpenCase = await DelayCase.distinct('shipment', { status: 'open' });
  const page = await Shipment.find({
    erasedAt: null,
    ...(after && { _id: { $gt: after } }),
    // Finished parcels matter only while they still have an open case.
    $or: [{ status: { $nin: FINISHED_STATUSES } }, { _id: { $in: withOpenCase } }],
  })
    .sort({ _id: 1 })
    .limit(PAGE_SIZE)
    .select('_id')
    .lean();

  const summary = { checked: page.length, opened: 0, updated: 0, closed: 0, unchanged: 0, failed: 0 };
  let carrierFailed = false;
  for (let i = 0; i < page.length; i += AT_ONCE) {
    const group = page.slice(i, i + AT_ONCE);
    const results = await Promise.allSettled(group.map(({ _id }) => checkShipment(_id, { settings })));
    results.forEach((result, j) => {
      if (result.status === 'fulfilled') {
        summary[result.value] += 1;
      } else {
        // One bad parcel must not stop the others.
        summary.failed += 1;
        carrierFailed ||= Boolean(result.reason?.fromCarrier);
        console.error(`Checking shipment ${group[j]._id} failed:`, result.reason);
      }
    });
  }
  // With no parcels left to follow, an old tracking problem no longer matters.
  if (!carrierFailed && (page.length || !after)) await clearAlert('carrier_down');
  // After the whole page, so that shared incidents have formed first.
  await queueInvestigations({ shipment: { $in: page.map(({ _id }) => _id) } });
  return { summary, next: page.length === PAGE_SIZE ? page.at(-1)._id.toString() : null };
}
