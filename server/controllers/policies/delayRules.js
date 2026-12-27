const HOUR = 60 * 60 * 1000;

export const FINISHED_STATUSES = ['delivered', 'cancelled', 'returned'];

// Today's date where the customer lives, as YYYY-MM-DD.
export const localDate = (now, timeZone) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

// The date worth telling a customer: later than promised and not already gone by.
export const newEtaOf = ({ etaDate, promisedDate }, today) =>
  etaDate && etaDate > promisedDate && etaDate >= today ? etaDate : null;

// The rules in section 1 of business-rules.md. Returns why the parcel is late,
// or null if it is not. Dates are YYYY-MM-DD text, so they compare as strings.
export function findDelay(shipment, { now, timeZone, silentParcelHours }) {
  const { status, etaDate, promisedDate, lastScanAt } = shipment;

  if (FINISHED_STATUSES.includes(status)) return null;
  if (etaDate && etaDate > promisedDate) return 'late_eta';
  // The parcel is on time until the end of the promised day.
  if (localDate(now, timeZone) > promisedDate) return 'promise_passed';
  // Before the first scan the parcel has not shipped, so it cannot be silent.
  if (lastScanAt && now - lastScanAt >= silentParcelHours * HOUR) return 'silent_parcel';
  return null;
}

// The same rules as a database filter, for lists and counts. It uses the UK date for
// everyone, so for a customer abroad it can differ from findDelay() for a few hours.
export const lateFilter = ({ now, silentParcelHours }) => ({
  status: { $nin: FINISHED_STATUSES },
  $or: [
    { etaDate: { $type: 'string' }, $expr: { $gt: ['$etaDate', '$promisedDate'] } },
    { promisedDate: { $lt: localDate(now, 'Europe/London') } },
    { lastScanAt: { $lte: new Date(now - silentParcelHours * HOUR) } },
  ],
});
