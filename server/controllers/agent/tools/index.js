import DelayCase from '../../../models/DelayCase.js';
import Order from '../../../models/Order.js';
import Settings from '../../../models/Settings.js';

const HOUR = 60 * 60 * 1000;

// Read-only. None of them take any input, so Claude can only ever see the case
// being investigated, and results leave out names, emails, order and tracking numbers.
const TOOLS = {
  get_tracking_events: {
    description:
      "Every scan and note the carrier recorded for this parcel, oldest first, each with an id to cite as evidence. This is the main evidence for a cause.",
    run: async ({ facts }) =>
      facts.events.map(({ id, status, description, location, occurredAt }) => ({ id, status, description, location, occurredAt })),
  },
  get_order_details: {
    description: 'What was ordered and when. Useful when the contents could explain a delay, such as a customs check.',
    run: async ({ facts }) => {
      const order = await Order.findById(facts.orderId).lean();
      return { placedAt: order.placedAt, items: order.items.map(({ name, quantity }) => ({ name, quantity })) };
    },
  },
  get_similar_delays: {
    description:
      "How many of this carrier's other parcels are currently delayed at the same place, counted by suspected cause. Helps tell a wider problem from one that affects only this parcel.",
    run: async ({ facts, caseId }) => {
      const { incidentWindowHours } = await Settings.load();
      const others = await DelayCase.find({
        _id: { $ne: caseId },
        status: 'open',
        carrier: facts.carrier,
        causeLocation: facts.lastLocation,
        createdAt: { $gte: new Date(Date.now() - incidentWindowHours * HOUR) },
      })
        .select('cause')
        .lean();
      const suspectedCauses = {};
      for (const { cause } of others) suspectedCauses[cause] = (suspectedCauses[cause] ?? 0) + 1;
      return { location: facts.lastLocation, otherDelayedParcels: others.length, suspectedCauses };
    },
  },
};

export const toolDefinitions = Object.entries(TOOLS).map(([name, { description }]) => ({
  name,
  description,
  input_schema: { type: 'object', properties: {}, additionalProperties: false },
}));

export async function runTool(name, state) {
  if (!Object.hasOwn(TOOLS, name)) return `There is no tool called ${name}`;
  return JSON.stringify(await TOOLS[name].run(state));
}
