import mongoose from 'mongoose';

// Stands in for Zendesk. Like the real service, it does NOT block duplicate
// tickets or replies: preventing those is our job.
const ticketSchema = new mongoose.Schema(
  {
    externalId: { type: String, index: true },
    requester: { name: String, email: String },
    subject: String,
    status: { type: String, enum: ['new', 'open', 'pending', 'solved'], default: 'new' },
    comments: [
      {
        _id: false,
        author: { type: String, enum: ['agent', 'staff', 'customer'] },
        public: Boolean,
        body: String,
        createdAt: { type: Date, default: Date.now },
      },
    ],
  },
  { collection: 'fake_zendesk_tickets', timestamps: true },
);

export const FakeZendeskTicket = mongoose.model('FakeZendeskTicket', ticketSchema);

function toTicket(doc) {
  if (!doc) return null;
  const { _id, externalId, requester, subject, status, comments } = doc.toObject();
  return { id: _id.toString(), externalId, requester, subject, status, comments };
}

async function update(ticketId, change) {
  const doc = await FakeZendeskTicket.findByIdAndUpdate(ticketId, change, {
    returnDocument: 'after',
    runValidators: true,
  });
  if (!doc) throw new Error(`Unknown ticket: ${ticketId}`);
  return toTicket(doc);
}

export async function createTicket({ externalId, requester, subject, privateNote }) {
  return toTicket(
    await FakeZendeskTicket.create({
      externalId,
      requester,
      subject,
      comments: [{ author: 'agent', public: false, body: privateNote }],
    }),
  );
}

export async function getTicket(ticketId) {
  return toTicket(await FakeZendeskTicket.findById(ticketId));
}

export async function findTicketByExternalId(externalId) {
  return toTicket(await FakeZendeskTicket.findOne({ externalId }));
}

export function addPrivateNote(ticketId, body) {
  return update(ticketId, { $push: { comments: { author: 'agent', public: false, body } } });
}

export function addPublicReply(ticketId, body) {
  return update(ticketId, {
    $set: { status: 'pending' },
    $push: { comments: { author: 'agent', public: true, body } },
  });
}

export function solveTicket(ticketId) {
  return update(ticketId, { $set: { status: 'solved' } });
}

// Fake only: pretends the customer answered the email.
export function addCustomerReply(ticketId, body) {
  return update(ticketId, {
    $set: { status: 'open' },
    $push: { comments: { author: 'customer', public: true, body } },
  });
}
