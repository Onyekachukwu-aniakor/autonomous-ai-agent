import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';

export const mode = 'fake';
export const replyDomain = 'reply.example.com';

// Stands in for Brevo: emails are kept in the database and go nowhere.
const schema = new mongoose.Schema(
  { to: String, replyTo: String, subject: String, text: String, key: { type: String, unique: true }, messageId: String },
  { collection: 'fake_emails', timestamps: true },
);

export const FakeEmail = mongoose.model('FakeEmail', schema);

export async function sendEmail({ to, replyTo, subject, text, key }) {
  const { messageId } = await FakeEmail.findOneAndUpdate(
    { key }, // like Brevo, sends one email per key
    { $setOnInsert: { to: to.email, replyTo, subject, text, messageId: `<${randomUUID()}@fake>` } },
    { upsert: true, returnDocument: 'after' },
  );
  return { messageId };
}

export async function findSentEmail({ key }) {
  const found = await FakeEmail.findOne({ key }).lean();
  return found && { messageId: found.messageId };
}
