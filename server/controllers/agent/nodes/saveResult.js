import Customer from '../../../models/Customer.js';
import DelayCase from '../../../models/DelayCase.js';
import Incident from '../../../models/Incident.js';
import Order from '../../../models/Order.js';
import { closeIncidentIfEmpty } from '../../services/incident.service.js';
import { step } from '../state.js';
import { fillIn, formatDate } from '../templates.js';

async function fillDraft(draft, facts, { customer, order }) {
  const [{ firstName }, { orderNumber }] = await Promise.all([Customer.findById(customer), Order.findById(order)]);
  const fill = (text, language) =>
    fillIn(text, { firstName, orderNumber, ...(facts.newEta && { newEta: formatDate(facts.newEta, language) }) });
  return {
    ...draft,
    text: fill(draft.text, draft.language),
    english: fill(draft.english, 'en'),
    etaVersion: facts.etaVersion,
    createdAt: new Date(),
  };
}

// Saves only if the case is exactly as it was when the run started. Safe to repeat.
export async function saveResult({ caseId, facts, finding, draft }) {
  const { summary, source, ...cause } = finding;
  const before = await DelayCase.findById(caseId).populate('incident').lean();
  const { incident } = before;
  const belongs = !incident || incident.cause === cause.cause;

  const saved = await DelayCase.updateOne(
    { _id: caseId, status: 'open', stage: 'investigating', factsKey: facts.factsKey },
    {
      $set: {
        ...cause,
        stage: 'investigated',
        investigation: { summary, source, at: new Date() },
        ticketDue: new Date(),
        ...(draft && { draft: await fillDraft(draft, facts, before) }),
      },
      // A parcel with a different problem should not share the incident's story.
      $unset: { ...(!belongs && { incident: 1 }), ...(!draft && { draft: 1 }) },
    },
    { runValidators: true },
  );

  if (!saved.matchedCount) {
    // The parcel moved on. Send the case back, unless staff took it or it closed.
    await DelayCase.updateOne({ _id: caseId, status: 'open', stage: 'investigating' }, { stage: 'detected' });
    return { outcome: 'out_of_date', steps: [step('save', 'The parcel changed during the run, so the result was not used')] };
  }

  if (incident && belongs && source === 'claude') {
    await Incident.updateOne({ _id: incident._id, summary: null }, { summary });
  }
  if (incident && !belongs) await closeIncidentIfEmpty(incident._id, new Date());
  return { outcome: 'investigated', steps: [step('save')] };
}
