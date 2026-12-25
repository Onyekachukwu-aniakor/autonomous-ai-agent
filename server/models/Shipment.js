import mongoose from 'mongoose';
import { COURIERS } from '../controllers/integrations/carrier/couriers.js';
import { SHIPMENT_STATUSES } from './constants.js';
import { calendarDate } from './fields.js';

const shipmentSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    carrier: { type: String, required: true },
    courier: { type: String, enum: Object.keys(COURIERS) }, // who delivers it, if staff told us
    trackingNumber: { type: String, required: true },
    status: { type: String, enum: SHIPMENT_STATUSES, default: 'pending' },
    promisedDate: { ...calendarDate, required: true },
    etaDate: calendarDate,
    // Goes up each time the carrier changes the ETA. Part of the key that stops
    // duplicate messages while still allowing a new one if the ETA slips again.
    etaVersion: { type: Number, default: 0 },
    lastScanAt: Date,
    lastLocation: String,
    erasedAt: Date, // the customer's data was removed, so it is no longer checked
    events: [
      {
        _id: false,
        eventId: { type: String, required: true },
        status: { type: String, enum: SHIPMENT_STATUSES, required: true },
        description: String,
        location: String,
        occurredAt: { type: Date, required: true },
      },
    ],
  },
  { timestamps: true },
);

shipmentSchema.index({ carrier: 1, trackingNumber: 1 }, { unique: true });
shipmentSchema.index({ status: 1, lastScanAt: 1 });

export default mongoose.model('Shipment', shipmentSchema);
