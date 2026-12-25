import { AppError } from '../../config/errors.js';
import Order from '../../models/Order.js';
import Shipment from '../../models/Shipment.js';
import { newOrderBody } from '../../validators/order.validator.js';
import { carrier } from '../integrations/carrier/index.js';
import { COURIERS } from '../integrations/carrier/couriers.js';
import { localDate } from '../policies/delayRules.js';
import { addOrder } from './order.service.js';

// Reads the rows of a spreadsheet, one parcel in each, as staff typed them.
const AT_ONCE = 10;
const DAY = 86_400_000;
const LABELS = {
  orderNumber: 'Order number',
  firstName: 'First name',
  lastName: 'Last name',
  email: 'Email',
  item: 'Item',
  amount: 'Amount',
  trackingNumber: 'Tracking number',
  promisedDate: 'Promised date',
};
const LANGUAGES = { english: 'en', french: 'fr', igbo: 'ig', hausa: 'ha', yoruba: 'yo' };
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const plain = (text) => text.toLowerCase().replace(/[^a-z]/g, '');

// 2027-01-31, 31/1/2027 (day first) or 31 January 2027. Null if it is no real date.
export function readDate(text) {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const uk = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
  const long = /^(\d{1,2})(?:st|nd|rd|th)?[ -]([a-z]{3,9})\.?,?[ -](\d{4})$/i.exec(text);
  let parts;
  if (iso) parts = iso.slice(1);
  else if (uk) parts = [uk[3], uk[2], uk[1]];
  else if (long) parts = [long[3], MONTHS.indexOf(long[2].slice(0, 3).toLowerCase()) + 1, long[1]];
  else return null;
  const [year, month, day] = parts.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null;
}

export function readPence(text) {
  const match = /^£?\s*(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(text);
  return match ? Number(match[1].replaceAll(',', '')) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null;
}

function readCourier(text) {
  const wanted = plain(text);
  if (!wanted) return undefined;
  return Object.keys(COURIERS).find((key) => plain(COURIERS[key].name) === wanted) ?? null;
}

const daysFrom = (today, date) => (Date.parse(date) - Date.parse(today)) / DAY;

function readRow(row, now) {
  const today = localDate(now, 'Europe/London');
  const problems = Object.keys(LABELS).filter((key) => !row[key]).map((key) => `${LABELS[key]} is missing`);
  const problem = (key, text) => row[key] && problems.push(text);

  const language = row.language ? (LANGUAGES[plain(row.language)] ?? Object.values(LANGUAGES).find((code) => code === plain(row.language))) : 'en';
  if (!language) problem('language', 'Language must be English, French, Igbo, Hausa or Yoruba');

  const amount = readPence(row.amount);
  if (amount === null) problem('amount', 'Amount must look like 20 or 20.50');

  const courier = readCourier(row.courier);
  if (courier === null) problem('courier', `Courier must be one of: ${Object.values(COURIERS).map(({ name }) => name).join(', ')}. Leave it empty if you are not sure`);

  // People copy them with spaces.
  const trackingNumber = row.trackingNumber.replace(/\s/g, '').toUpperCase();
  if (/^\d(\.\d+)?E\+\d+$/.test(trackingNumber)) {
    problem('trackingNumber', 'Excel has shortened the tracking number. Format that column as Text and type it again');
  } else if (!/^[A-Z0-9-]{5,50}$/.test(trackingNumber)) {
    problem('trackingNumber', 'Tracking number must be 5 to 50 letters and numbers');
  }

  const promisedDate = readDate(row.promisedDate);
  if (!promisedDate) problem('promisedDate', 'Promised date must look like 31/01/2027');
  else if (Math.abs(daysFrom(today, promisedDate)) > 180) problem('promisedDate', 'Promised date is more than 6 months away. Check the year');

  const orderDate = row.orderDate ? readDate(row.orderDate) : today;
  if (!orderDate) problem('orderDate', 'Order date must look like 31/01/2027');
  else if (orderDate > today) problem('orderDate', 'Order date is in the future');

  if (problems.length) return { problems };

  // The same checks as an order sent by a shop.
  const result = newOrderBody.safeParse({
    customer: { firstName: row.firstName, lastName: row.lastName, email: row.email, language },
    order: {
      orderNumber: row.orderNumber,
      items: [{ name: row.item, quantity: 1, unitPricePence: amount }],
      totalPence: amount,
      placedAt: orderDate === today ? now.toISOString() : `${orderDate}T12:00:00Z`,
    },
    parcel: { trackingNumber, promisedDate, courier },
  });
  if (!result.success) {
    return { problems: result.error.issues.map(({ path, message }) => `${LABELS[path.at(-1)] ?? LABELS.item}: ${message}`) };
  }
  const note = promisedDate < today ? 'The promised date has passed, so the agent will treat this parcel as late' : undefined;
  return { problems, values: result.data, note };
}

// Rows of one file that contradict each other.
function compareRows(rows) {
  const parcels = new Map();
  const orders = new Map();
  for (const { row, values, problems } of rows) {
    if (!values) continue;
    const { customer, order, parcel } = values;
    const sameParcel = parcels.get(parcel.trackingNumber);
    if (sameParcel) problems.push(`Same tracking number as row ${sameParcel}`);
    else parcels.set(parcel.trackingNumber, row);

    const sameOrder = orders.get(order.orderNumber);
    if (!sameOrder) orders.set(order.orderNumber, { row, customer, order });
    else if (sameOrder.customer.email !== customer.email) problems.push(`Same order number as row ${sameOrder.row}, but another customer`);
    else if (sameOrder.order.totalPence !== order.totalPence) problems.push(`Same order as row ${sameOrder.row}, but another amount. Put the total of the order in both`);
  }
}

// What we already have. addOrder() checks again, in case something changes meanwhile.
async function compareWithSaved(rows) {
  const read = rows.filter(({ values }) => values);
  const [shipments, orders] = await Promise.all([
    Shipment.find({ carrier: carrier.name, trackingNumber: { $in: read.map(({ values }) => values.parcel.trackingNumber) } }).populate('order', 'orderNumber').lean(),
    Order.find({ orderNumber: { $in: read.map(({ values }) => values.order.orderNumber) } }).populate('customer', 'email erasedAt').lean(),
  ]);
  for (const item of read) {
    const { customer, order, parcel } = item.values;
    const shipment = shipments.find(({ trackingNumber }) => trackingNumber === parcel.trackingNumber);
    const saved = orders.find(({ orderNumber }) => orderNumber === order.orderNumber);
    if (saved?.customer?.erasedAt) item.problems.push('This customer’s data has been deleted');
    else if (saved && saved.customer?.email !== customer.email) item.problems.push('This order number belongs to another customer');
    else if (shipment && shipment.order?.orderNumber !== order.orderNumber) item.problems.push('This tracking number belongs to another order');
    else if (shipment) item.known = true;
  }
}

async function saveRow(item) {
  try {
    const { created } = await addOrder(item.values);
    item.status = created ? 'added' : 'known';
  } catch (error) {
    if (!(error instanceof AppError)) console.error('Saving an uploaded order failed:', error);
    item.status = 'problem';
    item.problems.push(error instanceof AppError ? error.message : 'This row could not be saved. Please upload the file again');
  }
}

// One customer's rows take turns, because they share a customer and maybe an order.
async function saveRows(items) {
  const groups = [...Map.groupBy(items, ({ values }) => values.customer.email).values()];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let group = groups.pop(); group; group = groups.pop()) {
        for (const item of group) await saveRow(item);
      }
    }),
  );
}

// If this fails, the 30-minute check starts following them instead.
async function startTracking(items) {
  if (!items.length) return;
  try {
    const refused = await carrier.register(items.map(({ values }) => values.parcel));
    for (const { trackingNumber, problem } of refused) {
      items.find(({ values }) => values.parcel.trackingNumber === trackingNumber).note = `Saved, but ${problem}. Check the number and the courier`;
    }
  } catch (error) {
    console.error('Starting to follow new parcels failed:', error);
    for (const item of items) item.note = error.quota ? `Saved, but not followed yet: ${error.message}` : 'Saved. Tracking will start at the next 30-minute check';
  }
}

// Without `save` this only says what would happen. Uploading a file again is safe:
// parcels we already have are left as they are.
export async function uploadOrders({ rows, save }, now = new Date()) {
  const items = rows.map((row) => ({ row: row.row, typed: row, ...readRow(row, now) }));
  compareRows(items);
  await compareWithSaved(items);
  for (const item of items) item.status = item.problems.length ? 'problem' : item.known ? 'known' : 'new';

  if (save) {
    await saveRows(items.filter(({ status }) => status === 'new'));
    await startTracking(items.filter(({ status }) => status === 'added'));
  }
  return {
    rows: items.map(({ row, typed, values, status, problems, note }) => ({
      row,
      status,
      problems,
      note: status === 'known' ? undefined : note,
      orderNumber: typed.orderNumber,
      name: `${typed.firstName} ${typed.lastName}`.trim(),
      ...(values && {
        email: values.customer.email,
        language: values.customer.language,
        totalPence: values.order.totalPence,
        trackingNumber: values.parcel.trackingNumber,
        courier: COURIERS[values.parcel.courier]?.name,
        promisedDate: values.parcel.promisedDate,
      }),
    })),
  };
}
