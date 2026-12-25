import { AppError } from '../../config/errors.js';
import { publishJob } from '../integrations/qstash/index.js';
import { clearAlert, jobAlertKey, raiseAlert, recordCheckFinished } from '../services/alert.service.js';
import { continueCases, decideNextStep } from '../services/approval.service.js';
import { checkShipmentPage } from '../services/delay.service.js';
import { investigateCase } from '../services/investigation.service.js';
import { publishTicketUpdate, sendDueMessages } from '../services/outbox.service.js';
import { removeOldData } from '../services/privacy.service.js';
import { sendMessage } from '../services/sending.service.js';
import { queueDueTickets, syncOpenTickets, updateTicket } from '../services/ticket.service.js';

export async function checkShipments(req, res) {
  const { after } = req.valid.body;
  const { summary, next } = await checkShipmentPage(after);
  console.log('Checked shipments:', JSON.stringify(summary));

  // Once per check: pick up anything a crash or a lost job left behind.
  if (!after) {
    await syncOpenTickets(); // first, in case staff or the customer have written
    await continueCases();
    await queueDueTickets();
    await sendDueMessages();
    await removeOldData();
  }

  // Every parcel failing points to an outage, so let QStash try again later.
  if (summary.checked > 0 && summary.failed === summary.checked) {
    throw new AppError(503, 'No parcels could be checked');
  }

  if (next) {
    // The same for a retry of this job, so a retry does not start a second chain.
    const messageId = req.get('upstash-message-id') ?? Date.now();
    const deduplicationId = `check-${messageId}-${next}`.replace(/[^\w-]/g, '-');
    await publishJob('check-shipments', { after: next }, { deduplicationId });
  } else {
    await recordCheckFinished();
  }
  res.json({ ...summary, more: Boolean(next) });
}

export async function runInvestigation(req, res) {
  const { caseId } = req.valid.body;
  const result = await investigateCase(caseId);
  const nextStep = await decideNextStep(caseId);
  if (result === 'investigated') await publishTicketUpdate({ _id: caseId });
  await clearAlert(jobAlertKey('investigate-case', { caseId }));
  res.json({ result, nextStep });
}

export async function runSendMessage(req, res) {
  const { messageId } = req.valid.body;
  const result = await sendMessage(messageId);
  await clearAlert(jobAlertKey('send-message', { messageId }));
  res.json({ result });
}

export async function runUpdateTicket(req, res) {
  const { caseId } = req.valid.body;
  const result = await updateTicket(caseId);
  await clearAlert(jobAlertKey('update-ticket', { caseId }));
  res.json({ result });
}

// QStash calls this once a job has failed every try.
export async function jobFailed(req, res) {
  const { url, status, sourceBody } = req.valid.body;
  const name = new URL(url).pathname.split('/').at(-1);
  let body;
  try {
    body = JSON.parse(Buffer.from(sourceBody, 'base64').toString('utf8'));
  } catch {
    body = {}; // the job's name alone is still worth reporting
  }
  await raiseAlert('job_failed', `The job "${name}" failed every try. Last answer: ${status ?? 'none'}.`, jobAlertKey(name, body ?? {}));
  res.json({ result: 'recorded' });
}
