// A first guess at the cause from the carrier's own wording, used to spot shared
// incidents. The agent checks it in phase 7. No match means unknown, never a guess.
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
