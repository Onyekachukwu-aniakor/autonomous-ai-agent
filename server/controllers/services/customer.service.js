import { AppError } from '../../config/errors.js';
import Customer from '../../models/Customer.js';
import DelayCase from '../../models/DelayCase.js';
import Order from '../../models/Order.js';
import Outbox from '../../models/Outbox.js';
import Shipment from '../../models/Shipment.js';
import Ticket from '../../models/Ticket.js';
import * as ownDesk from '../integrations/helpdesk/ownDesk.js';
import { decideNextStep } from './approval.service.js';
import { caseSummary } from './case.service.js';
import { withdrawApprovals } from './closing.service.js';
import { paginate } from './paginate.js';
import { customerFilter } from './search.service.js';

const RECENT = 20;

export async function listCustomers({ page, limit, search }) {
  return paginate(Customer, { erasedAt: null, ...(search && (await customerFilter(search))) }, { page, limit, sort: { firstName: 1, lastName: 1, _id: 1 } });
}

export async function getCustomer(id) {
  const newest = (query) => query.sort({ createdAt: -1, _id: -1 }).limit(RECENT).lean();
  const [customer, orders, cases, tickets] = await Promise.all([
    Customer.findById(id).populate(['updatesChangedBy', 'erasedBy'].map((path) => ({ path, select: 'name' }))).lean(),
    newest(Order.find({ customer: id }).select('orderNumber totalPence placedAt')),
    newest(DelayCase.find({ customer: id }).populate(caseSummary)),
    newest(Ticket.find({ customer: id }).select('subject status updatedAt')),
  ]);
  if (!customer) throw new AppError(404, 'Customer not found');
  const parcels = await Shipment.find({ order: { $in: orders.map((order) => order._id) } }).select('order trackingNumber status promisedDate etaDate').lean();
  return {
    customer,
    orders: orders.map((order) => ({ ...order, parcels: parcels.filter((parcel) => parcel.order.equals(order._id)) })),
    cases,
    tickets,
  };
}

// Messages already on their way are stopped by the send gate. The ones staff have
// been asked about are withdrawn here, so nobody approves what cannot be sent.
async function stopUpdates(customer) {
  const waiting = await DelayCase.find({ customer, status: 'open', stage: 'awaiting_approval' }).select('_id').lean();
  for (const { _id } of waiting) {
    await DelayCase.updateOne({ _id, status: 'open', stage: 'awaiting_approval' }, { stage: 'investigated' });
    await withdrawApprovals(_id);
    await Outbox.updateMany(
      { delayCase: _id, messageType: 'holding', status: 'pending' },
      { status: 'cancelled', reason: 'The customer has opted out of updates' },
    );
  }
}

// The 30-minute check would do this too, but staff expect to see it now.
async function startUpdates(customer) {
  const ready = await DelayCase.find({ customer, status: 'open', stage: 'investigated' }).select('_id').lean();
  for (const { _id } of ready) await decideNextStep(_id);
}

export async function updateCustomer(id, changes, userId) {
  const before = await Customer.findById(id).lean();
  if (!before) throw new AppError(404, 'Customer not found');
  if (before.erasedAt) throw new AppError(409, 'This customer’s data has been deleted');

  const update = { ...changes };
  if ('acceptsUpdates' in changes && changes.acceptsUpdates !== before.acceptsUpdates) {
    Object.assign(update, { updatesChangedAt: new Date(), updatesChangedBy: userId });
  }
  const newAddress = changes.email && changes.email !== before.email;
  if (newAddress && (await ownDesk.isSendingTo(id))) {
    throw new AppError(409, 'An email to this customer is being sent now. Please try again in a few minutes');
  }

  let after;
  try {
    after = await Customer.findByIdAndUpdate(id, update, { returnDocument: 'after', runValidators: true }).lean();
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, 'Another customer already has this email address');
    throw error;
  }

  await ownDesk.updateRequester(id, before, after);
  if (changes.acceptsUpdates === false) await stopUpdates(id);
  if (changes.acceptsUpdates === true) await startUpdates(id);
  return getCustomer(id);
}
