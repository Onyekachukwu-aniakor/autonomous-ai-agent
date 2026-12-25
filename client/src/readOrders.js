// Turns a spreadsheet file into rows of text. The server decides what is right.
export const COLUMNS = [
  ['orderNumber', 'Order number', 'order no'],
  ['firstName', 'First name'],
  ['lastName', 'Last name', 'surname'],
  ['email', 'Email', 'email address'],
  ['language', 'Language'],
  ['item', 'Item'],
  ['amount', 'Amount', 'total'],
  ['courier', 'Courier', 'carrier'],
  ['trackingNumber', 'Tracking number', 'tracking no'],
  ['promisedDate', 'Promised date'],
  ['orderDate', 'Order date'],
];
const OPTIONAL = ['language', 'courier', 'orderDate'];
const MAX_ROWS = 200;
const MAX_BYTES = 5_000_000;

const plain = (value) => String(value ?? '').toLowerCase().replace(/[^a-z]/g, '');

function toText(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  // Excel keeps 15 digits of a number and turns the rest into zeros, so a longer
  // tracking number is already wrong. Sent like this, the server asks for it again.
  if (typeof value === 'number') return value >= 1e15 ? value.toExponential().toUpperCase() : String(Number(value.toFixed(6)));
  return String(value).trim();
}

async function readCells(file) {
  if (/\.csv$/i.test(file.name)) {
    const { default: Papa } = await import('papaparse');
    return Papa.parse((await file.text()).replace(/^\uFEFF/, '')).data;
  }
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Choose an Excel file (.xlsx) or a .csv file.');
  const { readSheet } = await import('read-excel-file/universal-single-thread');
  try {
    return await readSheet(await file.arrayBuffer());
  } catch {
    throw new Error('This file could not be opened. Save it again in Excel as .xlsx and retry.');
  }
}

export async function readOrders(file) {
  if (file.size > MAX_BYTES) throw new Error('This file is too big. Upload at most 200 parcels at a time.');
  const cells = await readCells(file);
  const titles = (cells[0] ?? []).map(plain);
  const places = COLUMNS.map(([key, ...names]) => [key, titles.findIndex((title) => names.some((name) => plain(name) === title))]);
  const missing = COLUMNS.filter(([key], i) => places[i][1] < 0 && !OPTIONAL.includes(key)).map(([, title]) => title);
  if (missing.length) throw new Error(`The first row must have these column titles: ${missing.join(', ')}.`);

  const rows = cells
    .map((line, i) => ({ row: i + 1, ...Object.fromEntries(places.map(([key, at]) => [key, at < 0 ? '' : toText(line[at])])) }))
    .slice(1)
    .filter(({ row, ...values }) => row && Object.values(values).some(Boolean));
  if (!rows.length) throw new Error('This file has no orders under the titles.');
  if (rows.length > MAX_ROWS) throw new Error(`This file has ${rows.length} parcels. Upload at most ${MAX_ROWS} at a time.`);
  return rows;
}
