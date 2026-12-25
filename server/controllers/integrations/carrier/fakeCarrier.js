import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';

// Stands in for a real carrier's own system. It has its own collection, so its
// data survives restarts and is separate from our Shipment records.
const parcelSchema = new mongoose.Schema(
  {
    trackingNumber: { type: String, required: true, unique: true },
    status: { type: String, required: true },
    etaDate: String,
    events: [
      {
        _id: false,
        eventId: String,
        status: String,
        description: String,
        location: String,
        occurredAt: Date,
      },
    ],
  },
  { collection: 'fake_carrier_parcels' },
);

export const FakeCarrierParcel = mongoose.model('FakeCarrierParcel', parcelSchema);

export const name = 'fake-carrier';

export async function getTracking(trackingNumber) {
  const parcel = await FakeCarrierParcel.findOne({ trackingNumber }).lean();
  if (!parcel) return null;

  const latest = parcel.events.at(-1);
  return {
    trackingNumber,
    status: parcel.status,
    etaDate: parcel.etaDate ?? null,
    lastScanAt: latest?.occurredAt ?? null,
    lastLocation: latest?.location ?? null,
    events: parcel.events,
  };
}

// Fake only: records a new scan and returns the webhook body a carrier would send.
// Leave etaDate out to keep the current ETA.
export async function addScan(trackingNumber, { status, description, location, etaDate }) {
  const event = { eventId: randomUUID(), status, description, location, occurredAt: new Date() };

  const parcel = await FakeCarrierParcel.findOneAndUpdate(
    { trackingNumber },
    { $set: { status, ...(etaDate && { etaDate }) }, $push: { events: event } },
    { returnDocument: 'after' },
  );
  if (!parcel) throw new Error(`Unknown tracking number: ${trackingNumber}`);

  return { ...event, trackingNumber, etaDate: parcel.etaDate ?? null };
}

// Fake only: follows every parcel it knows, so there is nothing to start or stop.
export const register = async () => [];
export const forget = async () => {};
