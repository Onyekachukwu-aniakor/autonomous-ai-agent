import { createHash } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { env } from '../../../config/env.js';
import { COURIERS } from './couriers.js';

// Follows parcels from many delivery companies. https://plus.17track.net/docs/
export const name = '17track';

const TIMEOUT_MS = 20_000;
const MOST_AT_ONCE = 40; // numbers in one request
const TRIES = 4; // it allows 3 requests a second
const GATHER_MS = 25;

const ALREADY_REGISTERED = -18019901;
const NOT_REGISTERED = -18019902;
const NO_COURIER_FOUND = -18019903;
const OUT_OF_QUOTA = [-18019907, -18019908];

async function post(path, body) {
  if (!env.TRACK17_API_KEY) throw new Error('TRACK17_API_KEY is not set');
  let res;
  for (let tries = 1; ; tries += 1) {
    res = await fetch(`https://api.17track.net/track/v2.4/${path}`, {
      method: 'POST',
      headers: { '17token': env.TRACK17_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status !== 429 || tries === TRIES) break;
    await wait(1000 * tries);
  }
  const answer = await res.json().catch(() => null);
  if (!res.ok || answer?.code !== 0 || !Array.isArray(answer.data?.accepted)) {
    // Its own message can repeat the tracking number, so leave that out.
    const code = answer?.data?.errors?.[0]?.code ?? answer?.code;
    throw new Error(`17TRACK answered ${res.status}${code ? ` (${code})` : ''} to ${path}`);
  }
  return { accepted: answer.data.accepted, rejected: answer.data.rejected ?? [] };
}

const chunks = (list) => Array.from({ length: Math.ceil(list.length / MOST_AT_ONCE) }, (_, i) => list.slice(i * MOST_AT_ONCE, (i + 1) * MOST_AT_ONCE));

// Without a courier, 17TRACK works out which one it is.
const toItem = ({ trackingNumber, courier }) => ({ number: trackingNumber, ...(courier && { carrier: COURIERS[courier].code }) });

const isFor = ({ trackingNumber, courier }) => ({ number, carrier }) =>
  number?.toUpperCase() === trackingNumber.toUpperCase() && (!courier || !carrier || carrier === COURIERS[courier].code);

function outOfQuota() {
  const error = new Error('The 17TRACK plan has no parcels left, so new parcels are not being followed');
  error.quota = true;
  return error;
}

// Starts following parcels. Each new one uses up one of the plan's parcels; one that
// is already followed is free. Answers with those that were refused, and why.
export async function register(parcels) {
  const refused = [];
  for (const group of chunks(parcels)) {
    const { rejected } = await post('register', group.map(toItem));
    for (const parcel of group) {
      const code = rejected.find(isFor(parcel))?.error?.code;
      if (!code || code === ALREADY_REGISTERED) continue;
      if (OUT_OF_QUOTA.includes(code)) throw outOfQuota();
      console.error(`17TRACK refused a tracking number (${code})`);
      refused.push({
        ...parcel,
        problem: code === NO_COURIER_FOUND ? '17TRACK could not tell which courier this is' : '17TRACK did not accept this tracking number',
      });
    }
  }
  return refused;
}

// Stops following a parcel and deletes it there, for when a customer's data is removed.
export async function forget(parcel) {
  const { rejected } = await post('deletetrack', [toItem(parcel)]);
  const code = rejected[0]?.error?.code;
  if (code && code !== NOT_REGISTERED) throw new Error(`17TRACK did not delete a parcel (${code})`);
}

const STATUSES = {
  InfoReceived: 'pending', // announced, but not handed over yet
  InTransit: 'in_transit',
  AvailableForPickup: 'in_transit',
  OutForDelivery: 'out_for_delivery',
  DeliveryFailure: 'exception',
  Expired: 'exception',
  Exception: 'exception',
  Delivered: 'delivered',
};

function toStatus(status, subStatus) {
  if (subStatus === 'Exception_Returned') return 'returned';
  if (subStatus === 'Exception_Cancel') return 'cancelled';
  return STATUSES[status] ?? 'in_transit';
}

function toEvent({ time_utc: utc, time_iso: iso, description, location, sub_status: subStatus }) {
  const occurredAt = new Date(utc ?? iso ?? NaN);
  if (Number.isNaN(occurredAt.getTime())) return null;
  // 17TRACK gives events no ID, and the same event must keep the same one.
  const eventId = createHash('sha256').update(JSON.stringify([occurredAt, description, location])).digest('hex').slice(0, 20);
  return {
    eventId,
    status: toStatus(subStatus?.split('_')[0], subStatus),
    description: description || undefined,
    location: location || undefined,
    occurredAt,
  };
}

// Only the courier's own date. 17TRACK also makes guesses, which can change from day
// to day, and each change would look like a new delay to tell the customer about.
function toEta({ source, from, to } = {}) {
  const date = source === 'Official' ? (to ?? from)?.slice(0, 10) : null;
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

// Answers null if the courier knows nothing about the parcel yet.
export function toTracking(trackingNumber, info) {
  const { status, sub_status: subStatus } = info?.latest_status ?? {};
  if (!status || status === 'NotFound') return null;

  // They come newest first; ours are oldest first.
  const found = (info.tracking?.providers ?? []).flatMap((provider) => provider.events ?? []).map(toEvent).filter(Boolean).reverse();
  const events = [...new Map(found.map((event) => [event.eventId, event])).values()].sort((a, b) => a.occurredAt - b.occurredAt);
  const lastScan = events.findLast((event) => event.status !== 'pending');
  return {
    trackingNumber,
    status: toStatus(status, subStatus),
    etaDate: toEta(info.time_metrics?.estimated_delivery_date),
    lastScanAt: lastScan?.occurredAt ?? null,
    lastLocation: lastScan?.location ?? null,
    events,
  };
}

async function answer(group) {
  const { accepted, rejected } = await post('gettrackinfo', group.map(({ parcel }) => toItem(parcel)));
  const unknown = [];
  for (const waiting of group) {
    const { parcel, resolve, reject } = waiting;
    const found = accepted.find(isFor(parcel));
    const code = rejected.find(isFor(parcel))?.error?.code;
    if (found) {
      try {
        resolve(toTracking(parcel.trackingNumber, found.track_info));
      } catch (error) {
        reject(error);
      }
    } else if (code === NOT_REGISTERED) unknown.push(waiting);
    else resolve(null);
  }
  // Added while 17TRACK was down, for example. Their tracking comes later.
  if (unknown.length) {
    await register(unknown.map(({ parcel }) => parcel));
    unknown.forEach(({ resolve }) => resolve(null));
  }
}

// Parcels asked for at the same moment share one request, because of the limit on
// requests a second.
let asked = [];
async function askTogether() {
  const all = asked;
  asked = [];
  for (const group of chunks(all)) {
    await answer(group).catch((error) => group.forEach(({ reject }) => reject(error)));
  }
}

export function getTracking(trackingNumber, courier) {
  return new Promise((resolve, reject) => {
    asked.push({ parcel: { trackingNumber, courier }, resolve, reject });
    if (asked.length === 1) setTimeout(askTogether, GATHER_MS);
  });
}
