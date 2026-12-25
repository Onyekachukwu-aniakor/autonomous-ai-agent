import mongoose from 'mongoose';
import { CASE_STAGES, CASE_STATUSES, CAUSES } from './constants.js';

const { ObjectId } = mongoose.Schema.Types;

const delayCaseSchema = new mongoose.Schema(
  {
    shipment: { type: ObjectId, ref: 'Shipment', required: true },
    order: { type: ObjectId, ref: 'Order', required: true },
    customer: { type: ObjectId, ref: 'Customer', required: true },
    incident: { type: ObjectId, ref: 'Incident', index: true },

    status: { type: String, enum: CASE_STATUSES, default: 'open' },
    stage: {
      type: String,
      enum: CASE_STAGES,
      default: 'detected',
    },
    delayReason: {
      type: String,
      enum: ['late_eta', 'silent_parcel', 'promise_passed'],
      required: true,
    },
    cause: { type: String, enum: CAUSES, default: 'unknown' },
    // The carrier events that support the cause. No evidence means not clear.
    causeEventIds: [String],
    causeLocation: String,
    carrier: String,
    // The shipment's ETA version when last checked. A higher one means it slipped again.
    etaVersion: { type: Number, default: 0 },

    // Changes whenever something the investigation relies on changes.
    factsKey: String,
    investigation: {
      type: new mongoose.Schema(
        { summary: String, source: { type: String, enum: ['claude', 'incident', 'rules'] }, at: Date },
        { _id: false },
      ),
    },
    // The message waiting to be approved or sent. Staff read the English version.
    draft: {
      type: new mongoose.Schema(
        {
          text: { type: String, required: true },
          english: { type: String, required: true },
          language: { type: String, required: true },
          source: { type: String, enum: ['claude', 'template'], required: true },
          etaVersion: Number,
          createdAt: Date,
        },
        { _id: false },
      ),
    },

    ticketId: String,
    ticketSystem: String, // where the ticket is: our own desk or Zendesk
    ticketDue: Date, // set when the ticket needs a new note or finishing off
    ticketSyncedAt: Date,
    ticketStatus: { type: String, enum: ['new', 'open', 'pending', 'hold', 'solved', 'closed'] },

    // Used for the success measure: did we tell them before they contacted us?
    firstNotifiedAt: Date,
    // The ETA version the customer was last told about. Only a newer one is news.
    notifiedEtaVersion: Number,
    // Held while a job works on this case's ticket or emails. See caseLock.js.
    lockedUntil: Date,
    customerContactedAt: Date,

    closedAt: Date,
    textRemovedAt: Date, // by the time limit or a deletion request
    closedReason: {
      type: String,
      enum: [
        'delivered',
        'delivered_before_contact',
        'back_on_track',
        'cancelled',
        'returned',
        'solved_by_staff',
        'data_deleted',
      ],
    },
  },
  { timestamps: true },
);

// Only one open case per shipment, however many webhooks arrive at once.
delayCaseSchema.index(
  { shipment: 1 },
  { unique: true, partialFilterExpression: { status: 'open' } },
);
delayCaseSchema.index({ status: 1, createdAt: -1 });
delayCaseSchema.index({ status: 1, closedAt: 1 });
delayCaseSchema.index({ ticketId: 1 }, { sparse: true });
delayCaseSchema.index({ customer: 1, status: 1 });
// For counting similar cases when looking for a shared incident.
delayCaseSchema.index({ carrier: 1, causeLocation: 1, cause: 1, createdAt: -1 });

export default mongoose.model('DelayCase', delayCaseSchema);
