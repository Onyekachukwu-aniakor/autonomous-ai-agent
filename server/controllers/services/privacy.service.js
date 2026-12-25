import { AppError } from '../../config/errors.js';
import Approval from '../../models/Approval.js';
import Customer from '../../models/Customer.js';
import DelayCase from '../../models/DelayCase.js';
import Order from '../../models/Order.js';
import Outbox from '../../models/Outbox.js';
import Shipment from '../../models/Shipment.js';
import Ticket from '../../models/Ticket.js';
import WebhookEvent from '../../models/WebhookEvent.js';
import { carrierOf } from '../integrations/carrier/index.js';
import * as ownDesk from '../integrations/helpdesk/ownDesk.js';
import { clearAlert, jobAlertKey, raiseAlert } from './alert.service.js';
import { withCaseLock } from './caseLock.js';
import { closeCase } from './closing.service.js';

// Section 7 of business-rules.md. Raw webhooks are deleted by an index in WebhookEvent.js.
const KEEP_MONTHS = 12;
const RESEND_KEEPS_MS = 30 * 24 * 60 * 60 * 1000;
const RECENTLY_MS = 24 * 60 * 60 * 1000;
const BATCH = 25; // for one 30-minute check
const REMOVED = '[removed]';
const JOB = 'remove-old-data';

// Takes the words out of a case and leaves the dates, cause and results for the
// figures. The order number stays, because the shop's accounts need it.
async function removeCaseText(caseId) {
  const ofCase = { delayCase: caseId };
  await Outbox.updateMany({ ...ofCase, status: 'pending' }, { status: 'cancelled', reason: 'The customer’s data was removed' });
  await Promise.all([
    Outbox.updateMany(ofCase, { $set: { 'payload.text': REMOVED }, $unset: { 'payload.english': 1 } }),
    Approval.updateMany(ofCase, { $set: { draft: REMOVED }, $unset: { english: 1 } }),
    // Kept as a mark, because the figures count which drafts staff changed.
    Approval.updateMany({ ...ofCase, editedText: { $ne: null } }, { editedText: REMOVED }),
    Ticket.deleteMany({ externalId: caseId.toString() }),
  ]);
  await DelayCase.updateOne(
    { _id: caseId },
    { $set: { textRemovedAt: new Date() }, $unset: { draft: 1, 'investigation.summary': 1, causeLocation: 1, ticketId: 1, ticketSystem: 1, ticketDue: 1 } },
  );
}

// Resend deletes its copies after 30 days. To have them gone sooner, its support
// team needs these IDs.
const emailIdsIn = (tickets) =>
  tickets
    .flatMap((ticket) => ticket.comments)
    .filter((c) => c.createdAt > Date.now() - RESEND_KEEPS_MS)
    .map((c) => (c.author === 'customer' ? c.requestId : c.email?.messageId))
    .filter(Boolean);

async function removeParcelDetails(customer) {
  const orders = await Order.distinct('_id', { customer });
  const shipments = await Shipment.find({ order: { $in: orders }, erasedAt: null }).select('carrier courier trackingNumber events').lean();
  for (const { _id, carrier, courier, trackingNumber, events } of shipments) {
    await carrierOf({ carrier }).forget({ trackingNumber, courier });
    await WebhookEvent.deleteMany({ source: carrier, 'payload.trackingNumber': trackingNumber });
    // A tracking number can lead to the address on the carrier's website.
    await Shipment.updateOne(
      { _id },
      {
        $set: {
          erasedAt: new Date(),
          trackingNumber: `removed-${_id}`,
          events: events.map(({ eventId, status, occurredAt }, i) => ({ eventId: eventId.includes(trackingNumber) ? `${i + 1}` : eventId, status, occurredAt })),
        },
        $unset: { lastLocation: 1 },
      },
    );
  }
}

// The customer record goes last, so that a removal cut off halfway can be repeated.
async function removeCustomerData({ _id, email }, userId) {
  const theirs = { $or: [{ customer: _id }, { customer: null, 'requester.email': email }] };
  await Customer.updateOne(
    { _id },
    { $set: { acceptsUpdates: false }, $addToSet: { erasedEmailIds: { $each: emailIdsIn(await Ticket.find(theirs).lean()) } } },
  );
  for (const caseId of await DelayCase.distinct('_id', { customer: _id })) {
    await withCaseLock(caseId, async () => {
      await closeCase(caseId, 'data_deleted');
      await removeCaseText(caseId);
    });
  }
  await Ticket.deleteMany(theirs);
  await removeParcelDetails(_id);
  await Customer.updateOne(
    { _id },
    {
      $set: { firstName: 'Deleted', lastName: 'customer', email: `${_id}@deleted.invalid`, language: 'en', timeZone: 'Europe/London', erasedAt: new Date(), erasedBy: userId },
      $unset: { updatesChangedAt: 1, updatesChangedBy: 1 },
    },
  );
}

// When a customer asks for their data to be deleted. Cannot be undone; safe to repeat.
export async function eraseCustomer(id, userId) {
  const customer = await Customer.findById(id).lean();
  if (!customer) throw new AppError(404, 'Customer not found');
  if (customer.erasedAt) return;
  if (await ownDesk.isSendingTo(id)) {
    throw new AppError(409, 'An email to this customer is being sent now. Please try again in a few minutes');
  }
  await removeCustomerData(customer, userId);
}

// Customers with nothing newer than the limit: no order, ticket or late parcel.
function findOldCustomers(limit) {
  const newer = (from, match) => ({ $lookup: { from, localField: '_id', foreignField: 'customer', pipeline: [{ $match: match }, { $limit: 1 }], as: from } });
  return Customer.aggregate([
    { $match: { createdAt: { $lt: limit }, erasedAt: null } },
    newer(Order.collection.name, { $or: [{ placedAt: { $gte: limit } }, { createdAt: { $gte: limit } }] }),
    newer(Ticket.collection.name, { updatedAt: { $gte: limit } }),
    newer(DelayCase.collection.name, { $or: [{ status: 'open' }, { closedAt: { $gte: limit } }] }),
    { $match: { [Order.collection.name]: [], [Ticket.collection.name]: [], [DelayCase.collection.name]: [] } },
    { $limit: BATCH },
    { $project: { email: 1 } },
  ]);
}

// Part of the 30-minute check, so it does a little at a time. Never throws: a
// problem here must not stop customers being told about late parcels.
export async function removeOldData(now = new Date()) {
  const limit = new Date(now);
  limit.setUTCMonth(limit.getUTCMonth() - KEEP_MONTHS);
  const problems = [];
  const each = async (items, work) => {
    for (const item of items) {
      try {
        await work(item);
      } catch (error) {
        problems.push(error);
        console.error('Removing old data failed:', error);
      }
    }
  };

  await each([
    async () => {
      const cases = await DelayCase.find({ status: 'closed', closedAt: { $lt: limit }, textRemovedAt: null }).limit(BATCH).select('_id').lean();
      await each(cases, ({ _id }) => withCaseLock(_id, () => removeCaseText(_id)));
    },
    async () => each(await findOldCustomers(limit), (customer) => removeCustomerData(customer)),
    // Emails from people who are not customers.
    () => Ticket.deleteMany({ externalId: /^email:/, status: 'solved', updatedAt: { $lt: limit } }),
    // Work already under way during a deletion may have written something after it.
    async () => {
      const recent = await Customer.distinct('_id', { erasedAt: { $gt: new Date(now - RECENTLY_MS) } });
      await each(await DelayCase.distinct('_id', { customer: { $in: recent } }), removeCaseText);
    },
  ], (work) => work());

  const key = jobAlertKey(JOB);
  if (problems.length) await raiseAlert('job_failed', `Removing old customer data failed: ${problems[0].message}`, key);
  else await clearAlert(key);
}
