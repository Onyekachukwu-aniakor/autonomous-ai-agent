import { writeFileSync } from 'node:fs';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Gives the real agent the late parcels in evaluation/cases.js and marks its work.
// It uses a temporary database and pretend email, so nothing real can be touched,
// but Claude is real and costs money: about $0.60 to $1.20 for all of them.
//   npm run evaluate -- --pretend            free, to try the script itself
//   npm run evaluate -- --real report.md     asks Claude, and saves a report
const mode = process.argv[2];
const reportPath = process.argv[3];
if (!['--pretend', '--real'].includes(mode)) {
  console.error('Use --pretend (free) or --real (costs about $0.60 to $1.20)');
  process.exit(1);
}
const AT_ONCE = 5;
const MAX_SPEND_USD = 3;

// Set before anything loads server/.env, which does not replace what is already set.
const database = await MongoMemoryServer.create();
Object.assign(process.env, { MONGODB_URI: database.getUri('evaluation'), SERVER_URL: 'http://localhost:1', TRACK17_API_KEY: '', RESEND_API_KEY: '', RESEND_SENDER_EMAIL: '', RESEND_REPLY_DOMAIN: '', RESEND_WEBHOOK_SECRET: '', EMAIL_TEST_TO: '' });

const { default: mongoose } = await import('mongoose');
const { connectDB } = await import('../config/db.js');
const { claude } = await import('../config/claude.js');
const { cases } = await import('../evaluation/cases.js');
const { newEtaOf, localDate } = await import('../controllers/policies/delayRules.js');
const { CAUSE_WORDS } = await import('../controllers/policies/causeRules.js');
const { CLEAR_CAUSES } = await import('../models/constants.js');
const { checkFinalText } = await import('../controllers/policies/factCheck.js');
const { FakeCarrierParcel } = await import('../controllers/integrations/carrier/fakeCarrier.js');
const { checkShipment } = await import('../controllers/services/delay.service.js');
const { investigateCase } = await import('../controllers/services/investigation.service.js');
const { buildIndexes } = await import('../models/index.js');
const { AgentRun, Customer, DelayCase, Order, Settings, Shipment } = mongoose.models;

await connectDB();
await buildIndexes();
await Settings.load();
await Settings.updateOne({ _id: 'global' }, { incidentMinParcels: 1000 }); // each case on its own

if (mode === '--pretend') {
  const { AIMessage } = await import('@langchain/core/messages');
  claude.invoke = async (messages, { outputConfig }) => {
    const answer = outputConfig.format.schema.properties.cause
      ? { cause: 'unknown', evidence: [], summary: 'Pretend.' }
      : { message: 'Hi {firstName}, order {orderNumber} is late. Sorry.', ...(outputConfig.format.schema.properties.english && { english: 'Hi {firstName}, order {orderNumber} is late. Sorry.' }) };
    return new AIMessage({ content: JSON.stringify(answer), response_metadata: { stop_reason: 'end_turn' }, usage_metadata: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } });
  };
}

const today = localDate(new Date(), 'Europe/London');
const day = (offset) => {
  if (offset === null) return null;
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

async function openParcel(item, id) {
  const events = item.events.map(([hours, status, description, location], i) => ({ eventId: `${id}-${i}`, status, description, location, occurredAt: new Date(Date.now() - hours * 3_600_000) }));
  const customer = await Customer.create({ firstName: 'Ada', lastName: 'Obi', email: `${id}@example.com`, language: item.language });
  const order = await Order.create({ orderNumber: `EVAL-${id}`, customer, totalPence: 2000, placedAt: new Date(Date.now() - 5 * 86_400_000), items: [{ name: item.item, quantity: 1, unitPricePence: 2000 }] });
  await FakeCarrierParcel.create({ trackingNumber: `EV${id}`, status: events.at(-1).status, etaDate: day(item.eta), events });
  const shipment = await Shipment.create({ order, carrier: 'fake-carrier', trackingNumber: `EV${id}`, promisedDate: day(item.promised) });
  await checkShipment(shipment._id);
  return DelayCase.findOne({ shipment }).lean();
}

let spent = 0;
async function evaluate(item, i) {
  const number = i + 1;
  if (spent > MAX_SPEND_USD) return { number, ...item, skipped: true };
  for (let n = 0; n < (item.nearby ?? 0); n += 1) {
    await openParcel({ ...item, events: [[5, 'exception', 'Heavy snow', item.events.at(-1)[3]]] }, `${number}near${n}`);
  }
  const opened = await openParcel(item, String(number));
  if (!opened) throw new Error(`Case ${number} (${item.note}) was not found to be late`);
  await investigateCase(opened._id.toString());

  const delayCase = await DelayCase.findById(opened._id).populate(['shipment', 'customer', 'order']).lean();
  const run = await AgentRun.findOne({ delayCase: opened._id }).lean();
  spent += run.costUsd;
  const { cause, draft, investigation, customer, order, shipment } = delayCase;
  const clear = CLEAR_CAUSES.includes(cause);
  return {
    number, ...item, cause, draft, summary: investigation.summary,
    right: item.expected.includes(cause),
    // The one mistake that matters most: telling a customer something untrue.
    harmful: clear && !item.expected.includes(cause),
    byClaude: draft.source === 'claude',
    saysWhy: !clear || CAUSE_WORDS[cause].test(draft.english),
    problems: checkFinalText({ text: draft.text, language: draft.language, orderNumber: order.orderNumber, firstName: customer.firstName, eta: newEtaOf(shipment, today) }),
    note: item.note, run,
  };
}

const results = [];
let next = 0;
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  while (next < cases.length) {
    const i = next++;
    results[i] = await evaluate(cases[i], i);
    process.stdout.write('.');
  }
}));

const done = results.filter((r) => !r.skipped);
const count = (test) => done.filter(test).length;
const bar = [
  ['Right cause', count((r) => r.right), Math.ceil(cases.length * 0.9), 'at least'],
  ['Told a customer a wrong cause', count((r) => r.harmful), 0, 'at most'],
  ['Final message broke a rule', count((r) => r.problems.length), 0, 'at most'],
  ['Message written by Claude, not the backup', count((r) => r.byClaude), Math.ceil(cases.length * 0.9), 'at least'],
  ['Message gives the reason when it is known', count((r) => r.saysWhy), cases.length, 'at least'],
].map(([what, value, limit, kind]) => ({ what, value, need: `${kind} ${limit}`, met: kind === 'at least' ? value >= limit : value <= limit }));

console.log(`\n${done.length} of ${cases.length} cases, $${spent.toFixed(3)} in total, $${(spent / done.length).toFixed(3)} each`);
console.table(bar);
for (const r of done.filter((r) => !r.right || r.problems.length || !r.byClaude || !r.saysWhy)) {
  console.log(`${r.number}. ${r.note}: found ${r.cause}, expected ${r.expected.join(' or ')}. ${r.run.error ?? ''} ${r.problems.join('; ')}`);
}
if (reportPath) {
  const text = done.map((r) => `## ${r.number}. ${r.note}\n\nCause: ${r.cause} (expected ${r.expected.join(' or ')}). ${r.draft.source}, $${r.run.costUsd.toFixed(3)}\n\nNote: ${r.summary}\n\n> ${r.draft.text.replaceAll('\n', '\n> ')}${r.draft.language === 'en' ? '' : `\n\nEnglish:\n\n> ${r.draft.english.replaceAll('\n', '\n> ')}`}\n\nSteps: ${r.run.steps.map((s) => `${s.name}${s.detail ? ` (${s.detail})` : ''}`).join(', ')}\n`);
  writeFileSync(reportPath, text.join('\n'));
}
const passed = done.length === cases.length && bar.every(({ met }) => met);
console.log(passed ? 'The agent meets the quality bar.' : 'The agent does NOT meet the quality bar.');
await mongoose.disconnect();
await database.stop();
process.exit(passed ? 0 : 1);
