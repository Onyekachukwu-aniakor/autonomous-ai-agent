import { AppError } from '../../config/errors.js';
import AgentRun from '../../models/AgentRun.js';
import Approval from '../../models/Approval.js';
import DelayCase from '../../models/DelayCase.js';
import Outbox from '../../models/Outbox.js';
import Settings from '../../models/Settings.js';
import { backupTemplate, fillIn, supportedLanguage } from '../agent/templates.js';
import { approvalReasons } from '../policies/approvalRules.js';
import { inCheckedLanguage } from '../policies/contactRules.js';
import { localDate, newEtaOf } from '../policies/delayRules.js';
import { checkFinalText } from '../policies/factCheck.js';
import { takeSlot } from './automation.service.js';
import { caseSummary } from './case.service.js';
import { countSent, messageKey, publishSend, queueMessage, saveMessage } from './outbox.service.js';
import { paginate } from './paginate.js';

const MINUTE = 60_000;

// Oldest first, because those customers have waited longest.
export function listApprovals({ page, limit, status }) {
  return paginate(Approval, { status }, {
    page,
    limit,
    sort: { createdAt: 1, _id: 1 },
    populate: [
      { path: 'delayCase', select: 'status stage ticketId ticketSystem delayReason cause investigation customer order shipment', populate: caseSummary },
      { path: 'decidedBy', select: 'name' },
    ],
  });
}

// Moves a case on only if it is exactly as it was when we read it.
const moveCase = async ({ _id, stage, factsKey }, changes) =>
  (await DelayCase.updateOne({ _id, status: 'open', stage, factsKey }, changes)).matchedCount === 1;

// Saved first, so a crash in between leaves something the next check can finish.
async function release(delayCase, message, automatic = false) {
  const payload = { ...message, factsKey: delayCase.factsKey, etaVersion: delayCase.etaVersion };
  const saved = await saveMessage({ delayCase, type: 'delay_update', payload, automatic });
  if (!(await moveCase(delayCase, { stage: 'ready_to_send' }))) return false;
  if (saved) await publishSend(saved);
  return true;
}

function holdingMessage({ customer, order }, settings) {
  const fill = (text) => fillIn(text, { firstName: customer.firstName, orderNumber: order.orderNumber });
  const language = supportedLanguage(customer.language);
  const message = { text: fill(backupTemplate(language, false)), english: fill(backupTemplate('en', false)), language };
  return inCheckedLanguage(message, settings);
}

async function openApproval(delayCase, message, reasons, settings) {
  const { _id, factsKey, etaVersion, cause } = delayCase;
  // One left over from before the parcel changed.
  await Approval.updateMany({ delayCase: _id, status: 'pending', factsKey: { $ne: factsKey } }, { status: 'withdrawn' });

  const run = await AgentRun.findOne({ threadId: `${_id}:${factsKey}` }).select('_id').lean();
  const holdingDueAt = settings.pilotMode || !settings.holdingMessages ? null : new Date(Date.now() + settings.approvalTimeoutMinutes * MINUTE);
  const { text: draft, english, language } = message;
  try {
    await Approval.create({
      delayCase: _id, agentRun: run._id, reasons, cause, draft, english, language, factsKey, etaVersion,
      ...(holdingDueAt && { holdingMessageDueAt: holdingDueAt }),
    });
  } catch (error) {
    if (error.code !== 11000) throw error; // already asked, for example before a crash
  }
  if (!(await moveCase(delayCase, { stage: 'awaiting_approval' }))) {
    // The same job running twice: the other one moved the case, so its approval stands.
    if (await DelayCase.exists({ _id, status: 'open', stage: 'awaiting_approval', factsKey })) return 'awaiting_approval';
    await Approval.updateMany({ delayCase: _id, status: 'pending', factsKey }, { status: 'withdrawn' });
    return 'changed';
  }
  if (holdingDueAt) {
    // It waits in the outbox. The send gate cancels it if staff answer first.
    const payload = { ...holdingMessage(delayCase, settings), factsKey, etaVersion };
    await queueMessage({ delayCase, type: 'holding', payload, sendAfter: holdingDueAt, automatic: true });
  }
  return 'awaiting_approval';
}

// After an investigation: send the draft, ask staff first, or do nothing.
// Safe to repeat.
export async function decideNextStep(caseId) {
  const delayCase = await DelayCase.findOne({ _id: caseId, status: 'open', stage: 'investigated' })
    .populate(['customer', 'order'])
    .lean();
  if (!delayCase?.draft || !delayCase.customer.acceptsUpdates) return 'nothing_to_send';

  const { etaVersion, draft, cause, order } = delayCase;
  const settings = await Settings.load();
  const alreadyTold = await Outbox.exists({ idempotencyKey: messageKey(caseId, 'delay_update', etaVersion), status: 'sent' });
  if (alreadyTold || (await countSent(delayCase.shipment)) >= settings.maxMessagesPerDelivery) {
    await moveCase(delayCase, { stage: 'notified', notifiedEtaVersion: etaVersion });
    return alreadyTold ? 'already_told' : 'limit_reached';
  }

  const message = inCheckedLanguage(draft, settings);
  const reasons = approvalReasons({ settings, totalPence: order.totalPence, cause, english: draft.english });
  if (!reasons.length && !(await takeSlot(messageKey(caseId, 'delay_update', etaVersion), settings.autoDailyLimit))) reasons.push('daily_limit');
  if (reasons.length) return openApproval(delayCase, message, reasons, settings);
  return (await release(delayCase, message, true)) ? 'ready_to_send' : 'changed';
}

// Carries out an approval. Safe to repeat.
const releaseApproved = (approval, delayCase) => {
  const { draft, editedText, english, language } = approval;
  // An edited message has no English version unless it is in English.
  const message = editedText
    ? { text: editedText, language, ...(language === 'en' && { english: editedText }) }
    : { text: draft, english, language };
  return release(delayCase, message);
};

const handToStaff = (delayCase) => moveCase(delayCase, { stage: 'with_staff' });

async function checkEditedText(text, { language, order, customer, shipment }) {
  const eta = newEtaOf(shipment, localDate(new Date(), customer.timeZone));
  const { orderNumber } = order;
  const problems = checkFinalText({ text, language, orderNumber, firstName: customer.firstName, eta });
  if (problems.length) throw new AppError(400, 'This message cannot be sent', problems);
}

export async function decideApproval(id, { decision, editedText }, userId) {
  const approval = await Approval.findById(id).lean();
  if (!approval) throw new AppError(404, 'Approval not found');
  if (approval.status === 'withdrawn') throw new AppError(409, 'The parcel has changed, so this message is out of date');
  if (approval.status !== 'pending') throw new AppError(409, 'Someone has already decided this approval');

  const delayCase = await DelayCase.findById(approval.delayCase).populate(['customer', 'order', 'shipment']).lean();
  if (delayCase.status !== 'open' || delayCase.stage !== 'awaiting_approval' || delayCase.factsKey !== approval.factsKey) {
    await Approval.updateOne({ _id: id, status: 'pending' }, { status: 'withdrawn' });
    throw new AppError(409, 'The parcel has changed, so this message is out of date');
  }

  const changes = { status: decision, decidedBy: userId, decidedAt: new Date() };
  // Text that matches the draft counts as approved unchanged.
  if (editedText && editedText !== approval.draft.trim()) {
    await checkEditedText(editedText, { ...delayCase, language: approval.language });
    changes.editedText = editedText;
  }

  // Matching on "pending" lets only one of two simultaneous decisions through.
  const decided = await Approval.findOneAndUpdate(
    { _id: id, status: 'pending' },
    { $set: changes },
    { returnDocument: 'after', runValidators: true },
  ).lean();
  if (!decided) throw new AppError(409, 'Someone has already decided this approval');

  // After a rejection staff take over, and the agent sends nothing more.
  if (decision === 'rejected') await handToStaff(delayCase);
  else await releaseApproved(decided, delayCase);
  return decided;
}

// Finishes cases that a crash or a lost job left halfway. One bad case must not
// stop the others.
export async function continueCases() {
  const cases = await DelayCase.find({ status: 'open', draft: { $exists: true }, stage: { $in: ['investigated', 'awaiting_approval'] } })
    .select('stage factsKey etaVersion')
    .lean();
  for (const delayCase of cases) {
    try {
      if (delayCase.stage === 'investigated') {
        await decideNextStep(delayCase._id);
        continue;
      }
      const approval = await Approval.findOne({ delayCase: delayCase._id, factsKey: delayCase.factsKey }).sort({ createdAt: -1, _id: -1 }).lean();
      if (approval?.status === 'approved') await releaseApproved(approval, delayCase);
      if (approval?.status === 'rejected') await handToStaff(delayCase);
      // Nobody can answer a withdrawn approval, so ask again.
      if ((!approval || approval.status === 'withdrawn') && (await moveCase(delayCase, { stage: 'investigated' }))) {
        await decideNextStep(delayCase._id);
      }
    } catch (error) {
      console.error(`Continuing case ${delayCase._id} failed:`, error);
    }
  }
}
