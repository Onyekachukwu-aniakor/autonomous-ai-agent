import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';

export const mode = 'fake';
export const replyDomain = 'reply.example.com';

// Stands in for Resend: emails are kept in the database and go nowhere.
const schema = new mongoose.Schema(
  { to: String, replyTo: String, subject: String, text: String, key: { type: String, unique: true }, messageId: String },
  { collection: 'fake_emails', timestamps: true },
);
export const FakeEmail = mongoose.model('FakeEmail', schema);

// Emails "from customers", in the form Resend returns them.
const receivedSchema = new mongoose.Schema({ _id: String, email: Object }, { collection: 'fake_received_emails', minimize: false });
export const FakeReceivedEmail = mongoose.model('FakeReceivedEmail', receivedSchema);

export async function sendEmail({ to, replyTo, subject, text, key }) {
  const { messageId } = await FakeEmail.findOneAndUpdate(
    { key }, // like Resend, sends one email per key
    { $setOnInsert: { to: to.email, replyTo, subject, text, messageId: randomUUID() } },
    { upsert: true, returnDocument: 'after' },
  );
  return { messageId };
}

export async function findSentEmail({ key }) {
  const found = await FakeEmail.findOne({ key }).lean();
  return found && { messageId: found.messageId };
}

export async function getReceivedEmail(id) {
  const found = await FakeReceivedEmail.findById(id).lean();
  if (!found) throw new Error(`Received email ${id} was not found`);
  return found.email;
}
