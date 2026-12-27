import Customer from '../../models/Customer.js';
import DelayCase from '../../models/DelayCase.js';
import Order from '../../models/Order.js';
import Shipment from '../../models/Shipment.js';

// The newest matches only, so that a very common search stays quick.
const MOST = 1000;

const containing = (text) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
const newestIds = async (Model, filter, field = '_id') =>
  (await Model.find(filter).sort({ _id: -1 }).limit(MOST).select(field).lean()).map((doc) => doc[field]);

// Every word must match, so "ada obi" finds Ada Obi but not Ada Smith.
const nameOrEmail = (search) => ({
  $and: search.split(/\s+/).map((word) => {
    const match = containing(word);
    return { $or: [{ firstName: match }, { lastName: match }, { email: match }] };
  }),
});

// Each of these answers with a filter for that kind of record.
export async function customerFilter(search) {
  const parcelOrders = await newestIds(Shipment, { trackingNumber: containing(search) }, 'order');
  const owners = await newestIds(Order, { $or: [{ orderNumber: containing(search) }, { _id: { $in: parcelOrders } }] }, 'customer');
  return { $or: [nameOrEmail(search), { _id: { $in: owners } }] };
}

export async function caseFilter(search) {
  const [customers, orders, shipments] = await Promise.all([
    newestIds(Customer, nameOrEmail(search)),
    newestIds(Order, { orderNumber: containing(search) }),
    newestIds(Shipment, { trackingNumber: containing(search) }),
  ]);
  return { $or: [{ customer: { $in: customers } }, { order: { $in: orders } }, { shipment: { $in: shipments } }] };
}

export async function shipmentFilter(search) {
  const customers = await newestIds(Customer, nameOrEmail(search));
  const orders = await newestIds(Order, { $or: [{ orderNumber: containing(search) }, { customer: { $in: customers } }] });
  return { $or: [{ trackingNumber: containing(search) }, { order: { $in: orders } }] };
}

export async function ticketFilter(search) {
  const match = containing(search);
  const [customers, cases] = await Promise.all([
    newestIds(Customer, nameOrEmail(search)),
    caseFilter(search).then((filter) => newestIds(DelayCase, filter)),
  ]);
  return {
    $or: [
      { subject: match },
      { 'requester.name': match },
      { 'requester.email': match },
      { customer: { $in: customers } },
      { externalId: { $in: cases.map(String) } },
    ],
  };
}
