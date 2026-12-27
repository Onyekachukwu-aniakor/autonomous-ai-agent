import mongoose from 'mongoose';
import { MESSAGE_TYPES } from './constants.js';

const outboxSchema = new mongoose.Schema(
  {
    delayCase: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DelayCase',
      required: true,
      index: true,
    },
    action: {
      type: String,
      enum: ['create_ticket', 'private_note', 'public_reply', 'solve_ticket'],
      required: true,
    },
    messageType: {
      type: String,
      enum: MESSAGE_TYPES,
      required: [
        function () {
          return this.action === 'public_reply';
        },
        'A public reply needs a messageType',
      ],
    },
    // The same action always produces the same key, so it can only be saved once.
    idempotencyKey: { type: String, required: true, unique: true },
    payload: { type: mongoose.Schema.Types.Mixed, required: true },
    status: {
      type: String,
      enum: ['pending', 'sent', 'cancelled'],
      default: 'pending',
    },
    automatic: { type: Boolean, default: false }, // nobody approved it
    failedAt: Date, // an automatic message that went wrong
    attempts: { type: Number, default: 0 },
    // Why it is waiting, was cancelled or last failed.
    reason: String,
    sendAfter: { type: Date, default: Date.now },
    sentAt: Date,
  },
  { timestamps: true },
);

outboxSchema.index({ status: 1, sendAfter: 1 });

export default mongoose.model('Outbox', outboxSchema);
