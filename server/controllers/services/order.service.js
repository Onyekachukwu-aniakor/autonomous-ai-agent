import { AppError } from '../../config/errors.js';
import Customer from '../../models/Customer.js';
import Order from '../../models/Order.js';
import Shipment from '../../models/Shipment.js';
import { carrier } from '../integrations/carrier/index.js';

const createOnce = (Model, key, values) =>
  Model.findOneAndUpdate(
    key,
    { $setOnInsert: values },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true, includeResultMetadata: true },
  );

// Each step creates its record only if missing. A shop that sends the same order
// again gets the saved one, and an interrupted request is finished by its retry.
// Sending a second tracking number adds another parcel to the order.
export async function addOrder({ customer, order, parcel }) {
  const shipmentKey = { carrier: carrier.name, trackingNumber: parcel.trackingNumber };
  const { email, ...customerValues } = customer;
  const { orderNumber, ...orderValues } = order;

  // Look before writing, so a clash does not leave half an order behind.
  const clash = await Shipment.findOne(shipmentKey).populate('order', 'orderNumber');
  if (clash && clash.order?.orderNumber !== orderNumber) {
    throw new AppError(409, 'This tracking number belongs to another order');
  }

  // Otherwise a shop that sends old orders again would bring deleted details back.
  const known = await Order.findOne({ orderNumber }).populate('customer', 'erasedAt').lean();
  if (known?.customer?.erasedAt) throw new AppError(409, 'This customer’s data has been deleted');

  // Saved preferences win, so a new order cannot undo a customer's opt-out.
  const { value: savedCustomer } = await createOnce(Customer, { email }, customerValues);
  const { value: savedOrder } = await createOnce(Order, { orderNumber }, { ...orderValues, customer: savedCustomer._id });
  if (!savedOrder.customer.equals(savedCustomer._id)) {
    throw new AppError(409, 'This order number belongs to another customer');
  }

  const { value: shipment, lastErrorObject } = await createOnce(Shipment, shipmentKey, {
    order: savedOrder._id,
    promisedDate: parcel.promisedDate,
    courier: parcel.courier,
  });
  return { created: !lastErrorObject.updatedExisting, customer: savedCustomer, order: savedOrder, shipment };
}
