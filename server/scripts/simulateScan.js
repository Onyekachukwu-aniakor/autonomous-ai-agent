import { createHmac } from 'node:crypto';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { env } from '../config/env.js';
import * as carrier from '../controllers/integrations/carrier/fakeCarrier.js';
import { refuseOnLive } from './liveDatabase.js';

// Plays the part of the carrier: records a new scan, then sends the webhook.
const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const scans = {
  late: { status: 'exception', description: 'Delayed: high parcel volumes at depot', location: 'Leeds', etaDate: day(9) },
  delivered: { status: 'delivered', description: 'Delivered', location: 'Leeds' },
  cancelled: { status: 'cancelled', description: 'Shipment cancelled by sender', location: 'Leeds' },
};
const [trackingNumber, kind] = process.argv.slice(2);

try {
  if (!scans[kind]) throw new Error('Use: npm run simulate -- FAKE1001GB late (or delivered, cancelled)');
  await connectDB();
  await refuseOnLive();
  const body = JSON.stringify(await carrier.addScan(trackingNumber, scans[kind]));
  const signature = createHmac('sha256', env.CARRIER_WEBHOOK_SECRET).update(body).digest('hex');
  const res = await fetch(new URL('/api/webhooks/carrier', env.SERVER_URL), {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-carrier-signature': signature },
    body,
  });
  console.log(res.status, await res.text());
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
