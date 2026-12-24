import mongoose from 'mongoose';
import { CASE_STATUSES, CAUSES } from './constants.js';

const incidentSchema = new mongoose.Schema(
  {
    carrier: { type: String, required: true },
    location: { type: String, required: true },
    cause: { type: String, enum: CAUSES, required: true },
    summary: String,
    status: { type: String, enum: CASE_STATUSES, default: 'open' },
    closedAt: Date,
  },
  { timestamps: true },
);

incidentSchema.index(
  { carrier: 1, location: 1, cause: 1 },
  { unique: true, partialFilterExpression: { status: 'open' } },
);

export default mongoose.model('Incident', incidentSchema);
