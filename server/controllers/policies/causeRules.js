// A first guess at the cause from the carrier's own wording, used to spot shared
// incidents. The agent then checks it. No match means unknown, never a guess.
const PATTERNS = [
  ['lost_or_damaged', /\b(lost|damaged|missing parcel|destroyed)\b/i],
  ['customs_hold', /^(?!.*\b(cleared|released)\b).*\bcustoms\b/i],
  ['address_problem', /\b(address (is )?(incomplete|incorrect|invalid|not found)|(incomplete|incorrect|invalid|wrong) address)\b/i],
  ['failed_attempt', /\b(delivery (was )?attempted|attempted delivery|failed (delivery )?attempt|nobody home|no one home)\b/i],
  ['weather', /\b(snow|storm|flood(ing|s|ed)?|severe weather|bad weather|adverse weather|high winds)\b/i],
  ['carrier_backlog', /\b(backlog|high (parcel )?volumes?|staff shortages?)\b/i],
];

// Only these affect many parcels at once. Five wrong addresses in one city are
// five separate problems, not one incident.
export const SHARED_CAUSES = ['weather', 'carrier_backlog', 'customs_hold'];

// Clear enough to tell a customer. The others need staff to look first.
export const CLEAR_CAUSES = ['weather', 'carrier_backlog', 'customs_hold', 'failed_attempt', 'address_problem'];

// Everyday words that would tell a customer about each cause.
export const CAUSE_WORDS = {
  weather: /\b(weather|snow\w*|storms?|flood\w*|ice|icy|winds?)\b/i,
  carrier_backlog: /\b(backlogs?|(high|large|unusual) (parcel )?(volumes?|numbers?)|more parcels than|staff shortages?|short-staffed|busy|busier)\b/i,
  customs_hold: /\b(customs|border)\b/i,
  failed_attempt: /\b(attempt\w*|tried to (deliver|bring|drop)|nobody|no one)\b/i,
  address_problem: /\b((incomplete|incorrect|wrong|missing|full|check|confirm)( \w+){0,3} address|address (is|was|looks|appears|seems|needs|details))\b/i,
  lost_or_damaged: /\b(lost|damaged?|broken)\b/i,
};

export function findCause(events) {
  const newestFirst = [...events].sort((a, b) => b.occurredAt - a.occurredAt);
  for (const event of newestFirst) {
    const match = PATTERNS.find(([, pattern]) => pattern.test(event.description ?? ''));
    if (match) {
      return { cause: match[0], causeEventIds: [event.eventId], causeLocation: event.location ?? null };
    }
  }
  return { cause: 'unknown', causeEventIds: [], causeLocation: null };
}

// Accepts Claude's cause only if real carrier events back it and the carrier's
// own wording does not point to something else. Otherwise staff decide.
export function confirmCause({ cause, eventIds }, events) {
  const unknown = { cause: 'unknown', causeEventIds: [], causeLocation: null };
  if (cause === 'unknown') return unknown;

  const evidence = events.filter((event) => eventIds.includes(event.eventId));
  if (!evidence.length) return { ...unknown, note: `No carrier event supports "${cause}"` };

  const wording = findCause(events).cause;
  if (wording !== 'unknown' && wording !== cause) {
    return { ...unknown, note: `Claude found "${cause}" but the carrier's wording suggests "${wording}"` };
  }
  return { cause, causeEventIds: evidence.map((e) => e.eventId), causeLocation: evidence.at(-1).location ?? null };
}
