import { randomUUID } from 'node:crypto';
import Ticket from '../../../models/Ticket.js';
import { email } from '../email/index.js';

export const name = 'own-desk';

const GIVE_UP_MS = 60 * 60 * 1000;
const NOT_SENT = ['sending', 'failed'];

const reached = (comment) => !NOT_SENT.includes(comment.email?.status);

// What the agent's rules see. A message that has not gone out is left out.
function toTicket(doc) {
  if (!doc) return null;
  return {
    id: doc._id.toString(),
    externalId: doc.externalId,
    requester: doc.requester,
    subject: doc.subject,
    status: doc.status,
    comments: doc.comments.filter(reached).map((c) => ({
      author: c.author,
      public: c.public,
      body: c.body,
      createdAt: c.createdAt,
      ...(c.email?.status === 'bounced' && { bounced: true }),
    })),
  };
}

async function update(filter, change) {
  const doc = await Ticket.findOneAndUpdate(filter, change, { returnDocument: 'after', runValidators: true }).lean();
  if (!doc) throw new Error(`Ticket ${filter._id} was not found`);
  return doc;
}

const setEmail = (ticketId, commentId, values, extra = {}) =>
  update(
    { _id: ticketId, 'comments._id': commentId },
    { $set: { ...extra, ...Object.fromEntries(Object.entries(values).map(([key, value]) => [`comments.$.email.${key}`, value])) } },
  );

// Creates it once per externalId; a repeat returns the first.
async function createOnce(values) {
  try {
    return await Ticket.create(values);
  } catch (error) {
    if (error.code !== 11000) throw error;
    return Ticket.findOne({ externalId: values.externalId });
  }
}

export async function createTicket({ externalId, requester, customer, subject, privateNote }) {
  return toTicket(
    await createOnce({ externalId, requester, customer, subject, comments: [{ author: 'agent', public: false, body: privateNote }] }),
  );
}

// We were cut off while sending, so ask whether each email went out.
async function settle(doc) {
  const unsure = doc?.comments.filter((c) => c.email?.status === 'sending') ?? [];
  let latest = doc;
  for (const { _id, email: { key, triedAt } } of unsure) {
    const found = await email.findSentEmail({ to: doc.requester, key, triedAt });
    if (found) latest = await setEmail(doc._id, _id, { status: 'sent', ...found });
    else if (Date.now() - triedAt > GIVE_UP_MS) latest = await setEmail(doc._id, _id, { status: 'failed', reason: 'It was interrupted' });
  }
  return latest;
}

export async function getTicket(ticketId) {
  return toTicket(await settle(await Ticket.findById(ticketId).lean()));
}

export async function findTicketByExternalId(externalId) {
  return toTicket(await settle(await Ticket.findOne({ externalId }).lean()));
}

export async function addPrivateNote(ticketId, body, { author = 'agent', staff, requestId = randomUUID() } = {}) {
  await Ticket.updateOne(
    { _id: ticketId, 'comments.requestId': { $ne: requestId } },
    { $push: { comments: { author, public: false, body, staff, requestId } } },
    { runValidators: true },
  );
}

// Saved before it is sent, so a crash leaves something to check. The same
// request, or the same words from the agent, is never emailed twice.
export async function addPublicReply(ticketId, body, { author = 'agent', staff, requestId } = {}) {
  const same = (c) => (requestId ? c.requestId === requestId : c.author === author && c.body === body && NOT_SENT.includes(c.email?.status));
  let ticket = await Ticket.findById(ticketId).lean();
  if (!ticket) throw new Error(`Ticket ${ticketId} was not found`);

  let comment = ticket.comments.find(same);
  if (comment && reached(comment)) return toTicket(ticket);
  const retry = comment?.email.status === 'sending';
  // Trying again keeps the key, and the time of the first try to look for it from.
  const attempt = retry ? comment.email : { status: 'sending', key: randomUUID(), triedAt: new Date() };

  if (comment && !retry) await setEmail(ticketId, comment._id, attempt);
  if (!comment) {
    requestId ??= attempt.key;
    ticket = await Ticket.findOneAndUpdate(
      { _id: ticketId, 'comments.requestId': { $ne: requestId } },
      { $push: { comments: { author, public: true, body, staff, requestId, email: attempt } } },
      { returnDocument: 'after', runValidators: true },
    ).lean();
    if (!ticket) return getTicket(ticketId); // a double click: the first one is sending it
    comment = ticket.comments.find((c) => c.requestId === requestId);
  }

  let sent;
  try {
    sent = await email.sendEmail({
      to: { email: ticket.requester.email, name: ticket.requester.name },
      replyTo: `ticket-${ticket.replyKey}@${email.replyDomain}`,
      subject: ticket.subject,
      text: comment.body,
      key: attempt.key,
    });
  } catch (error) {
    // A refusal says nothing about an earlier try, so settle() finds that out.
    if (error.refused && !retry) await setEmail(ticketId, comment._id, { status: 'failed', reason: error.message });
    throw error;
  }
  return toTicket(await setEmail(ticketId, comment._id, { status: 'sent', ...sent }, { status: 'pending' }));
}

// Is an email to this customer on its way right now?
export const isSendingTo = async (customer) =>
  Boolean(
    await Ticket.exists({
      customer,
      comments: { $elemMatch: { 'email.status': 'sending', 'email.triedAt': { $gt: new Date(Date.now() - GIVE_UP_MS) } } },
    }),
  );

// Replies on existing tickets must go to the customer's new address too. A name the
// customer wrote themselves, and any other address they wrote from, are left alone.
export async function updateRequester(customer, before, after) {
  const fullName = ({ firstName, lastName }) => `${firstName} ${lastName}`;
  await Ticket.updateMany({ customer, 'requester.name': fullName(before) }, { 'requester.name': fullName(after) }, { timestamps: false });
  await Ticket.updateMany({ customer, 'requester.email': before.email }, { 'requester.email': after.email }, { timestamps: false });
}

export async function setStatus(ticketId, status) {
  return toTicket(await update({ _id: ticketId }, { status }));
}
export const solveTicket = (ticketId) => setStatus(ticketId, 'solved');

// The secret part of one of our reply addresses. Any domain will do, so replies to
// older emails still arrive after RESEND_REPLY_DOMAIN changes: only the key matters.
export function replyKeyIn(addresses) {
  const pattern = /^ticket-([a-f0-9]{32})@[^@\s]+$/i;
  return addresses.map((address) => pattern.exec(address.trim())?.[1].toLowerCase()).find(Boolean);
}

// An out-of-office answer is kept as a note, because nobody has really written.
export async function addCustomerReply(replyKey, { body, requestId, attachments, automatic = false }) {
  const comment = { author: 'customer', public: !automatic, body, requestId, attachments };
  const change = { $push: { comments: comment }, ...(!automatic && { $set: { status: 'open' } }) };
  await Ticket.updateOne({ replyKey, 'comments.requestId': { $ne: requestId } }, change, { runValidators: true });
  const ticket = await Ticket.findOne({ replyKey }).select('_id').lean();
  return ticket?._id.toString();
}

// A new email that is not a reply to any ticket.
export async function createCustomerTicket({ requester, customer, subject, body, requestId, attachments }) {
  const { _id } = await createOnce({
    externalId: `email:${requestId}`,
    requester,
    customer,
    subject,
    status: 'open',
    comments: [{ author: 'customer', public: true, body, requestId, attachments }],
  });
  return _id.toString();
}

// Finds the ticket one of our emails belongs to, from what Resend says about it. Its report can
// come before we have saved that the email went, so then it has to come again.
async function updateByEmail({ key, messageId }, change) {
  const isIt = (email) => email && (email.messageId === messageId || (key && email.key === key));
  const ticket = await Ticket.findOne({ $or: [{ 'comments.email.messageId': messageId }, ...(key ? [{ 'comments.email.key': key }] : [])] }).lean();
  const comment = ticket?.comments.find((c) => isIt(c.email));
  if (!comment) return null;
  if (comment.email.status === 'sending') throw new Error('This email is still being sent');
  return toTicket(await update({ _id: ticket._id, 'comments._id': comment._id }, change));
}

export const reopenForEmail = (about) => updateByEmail(about, { $set: { status: 'open' } });

export function markBounced(about, reason) {
  return updateByEmail(about, { $set: { status: 'open', 'comments.$.email.status': 'bounced', 'comments.$.email.reason': reason } });
}
