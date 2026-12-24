import DelayCase from '../../../models/DelayCase.js';
import { findCause } from '../../policies/causeRules.js';
import { localDate } from '../../policies/delayRules.js';
import { step } from '../state.js';
import { supportedLanguage } from '../templates.js';

const MAX_TEXT = 300; // carrier text is not ours, so keep it short

// Takes a snapshot of everything the run needs. If the parcel changes while the
// run is going, factsKey no longer matches and the result is thrown away.
export async function loadCase({ caseId }) {
  const delayCase = await DelayCase.findById(caseId).populate(['customer', 'shipment', 'incident']).lean();
  const { customer, shipment, incident } = delayCase;
  const today = localDate(new Date(), customer.timeZone);
  const { etaDate = null, promisedDate, events } = shipment;

  const facts = {
    factsKey: delayCase.factsKey,
    etaVersion: delayCase.etaVersion,
    delayReason: delayCase.delayReason,
    orderId: delayCase.order.toString(),
    carrier: delayCase.carrier,
    lastLocation: shipment.lastLocation ?? null,
    today,
    promisedDate,
    etaDate,
    // Only a later date that has not already gone by is worth telling a customer.
    newEta: etaDate && etaDate > promisedDate && etaDate >= today ? etaDate : null,
    language: supportedLanguage(customer.language),
    acceptsUpdates: customer.acceptsUpdates,
    // Short ids, because the carrier's own can contain the tracking number.
    events: [...events]
      .sort((a, b) => a.occurredAt - b.occurredAt)
      .map((event, i) => ({
        id: `E${i + 1}`,
        eventId: event.eventId,
        status: event.status,
        description: event.description?.slice(0, MAX_TEXT) ?? null,
        location: event.location?.slice(0, MAX_TEXT) ?? null,
        occurredAt: event.occurredAt.toISOString(),
      })),
  };

  // A shared incident is investigated once. Its other parcels reuse the answer,
  // unless something different has since happened to this one.
  const own = findCause(events);
  const reuse = incident?.status === 'open' && incident.summary && own.cause === incident.cause;
  return {
    facts,
    ...(reuse && { finding: { ...own, summary: `From the shared incident: ${incident.summary}`, source: 'incident' } }),
    steps: [step('load_case', reuse ? 'Using the cause already found for the shared incident' : undefined)],
  };
}
