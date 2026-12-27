import mongoose from 'mongoose';
import { APPROVAL_STATUSES, CAUSES } from './constants.js';

const { ObjectId } = mongoose.Schema.Types;

const approvalSchema = new mongoose.Schema(
  {
    delayCase: { type: ObjectId, ref: 'DelayCase', required: true },
    agentRun: { type: ObjectId, ref: 'AgentRun', required: true },
    reasons: {
      type: [{ type: String, enum: ['high_value', 'refund', 'unclear_cause', 'pilot', 'not_automatic', 'daily_limit'] }],
      validate: { validator: (list) => list.length > 0, message: 'A reason is required' },
    },
    // Shows which kinds of delay staff approve unchanged.
    cause: { type: String, enum: CAUSES },
    // The exact text to be sent, with an English version for staff.
    draft: { type: String, required: true },
    english: String,
    language: { type: String, default: 'en' },
    // What the draft was based on. If the parcel changes, the approval is withdrawn.
    factsKey: { type: String, required: true },
    etaVersion: { type: Number, required: true },
    // Set only if staff changed the draft. Shows how often drafts are approved unchanged.
    editedText: String,
    status: { type: String, enum: APPROVAL_STATUSES, default: 'pending' },
    decidedBy: { type: ObjectId, ref: 'User' },
    decidedAt: Date,
    holdingMessageDueAt: Date,
  },
  { timestamps: true },
);

approvalSchema.index(
  { delayCase: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } },
);
approvalSchema.index({ status: 1, createdAt: 1 });

export default mongoose.model('Approval', approvalSchema);
