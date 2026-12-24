import mongoose from 'mongoose';
import { ALERT_TYPES } from './constants.js';

// Something staff should know is broken. The same problem stays one open alert
// and is counted, however often it happens.
const alertSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ALERT_TYPES, required: true },
    // What it is about, such as one job. Unique while open.
    key: { type: String, required: true },
    message: { type: String, required: true },
    count: { type: Number, default: 0 },
    lastSeenAt: Date,
    status: { type: String, enum: ['open', 'resolved'], default: 'open' },
    resolvedAt: Date,
    // Empty if it was resolved because the problem went away.
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

alertSchema.index({ key: 1 }, { unique: true, partialFilterExpression: { status: 'open' } });
alertSchema.index({ status: 1, createdAt: -1 });

export default mongoose.model('Alert', alertSchema);
