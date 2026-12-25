import { env } from '../../../config/env.js';
import * as fakeCarrier from './fakeCarrier.js';
import * as track17 from './track17.js';

export { fakeCarrier, track17 };

// Each shipment remembers which of these it was added with, so the sample parcels
// keep using the pretend carrier after a real one is connected.
const CARRIERS = { [fakeCarrier.name]: fakeCarrier, [track17.name]: track17 };

// For new parcels.
export const carrier = env.TRACK17_API_KEY ? track17 : fakeCarrier;

export function carrierOf({ carrier: name }) {
  const found = CARRIERS[name];
  if (!found) throw new Error(`Unknown carrier: ${name}`);
  return found;
}
