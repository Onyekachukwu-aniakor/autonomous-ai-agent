import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { TICKET_STATUSES } from './constants.js';

const { ObjectId } = mongoose.Schema.Types;

const commentSchema = new mongoose.Schema({
  author: { type: String, enum: ['agent', 'staff', 'customer'], required: true },
  // The customer sees public comments. The rest are notes for staff.
  public: { type: Boolean, required: true },
  body: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
  staff: { type: ObjectId, ref: 'User' },
  // Names what caused this comment, so a repeat does not add it twice.
  requestId: String,
  attachments: { type: [String], default: undefined }, // file names only
  // Only for public comments we send. "failed" was never sent; "bounced" was
  // sent but did not arrive.
  email: {
    type: new mongoose.Schema(
      {
        status: { type: String, enum: ['sending', 'sent', 'failed', 'bounced'], required: true },
        key: String, // lets Resend spot a repeat, and lets us find the email there
        messageId: String, // Resend's ID for it
        triedAt: Date,
        reason: String,
      },
      { _id: false },
    ),
  },
});

const ticketSchema = new mongoose.Schema(
  {
    // The case ID, or "email:<id>" for one started by a customer.
    externalId: { type: String, required: true, unique: true },
    customer: { type: ObjectId, ref: 'Customer' },
    requester: { name: String, email: { type: String, required: true, lowercase: true, trim: true } },
    subject: { type: String, required: true },
    status: { type: String, enum: TICKET_STATUSES, default: 'new' },
    // Part of the reply address, so it must be impossible to guess.
    replyKey: { type: String, unique: true, default: () => randomBytes(16).toString('hex') },
    comments: [commentSchema],
  },
  { timestamps: true },
);

ticketSchema.index({ status: 1, updatedAt: -1 });
ticketSchema.index({ updatedAt: -1 });
ticketSchema.index({ customer: 1 });
ticketSchema.index({ 'comments.email.key': 1 });
ticketSchema.index({ 'comments.email.messageId': 1 });

export default mongoose.model('Ticket', ticketSchema);
