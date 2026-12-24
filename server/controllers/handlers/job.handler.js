import { AppError } from '../../config/errors.js';
import { publishJob } from '../integrations/qstash/index.js';
import { checkShipmentPage } from '../services/delay.service.js';
import { investigateCase } from '../services/investigation.service.js';

export async function checkShipments(req, res) {
  const { summary, next } = await checkShipmentPage(req.valid.body.after);
  console.log('Checked shipments:', JSON.stringify(summary));

  // Every parcel failing points to an outage, so let QStash try again later.
  if (summary.checked > 0 && summary.failed === summary.checked) {
    throw new AppError(503, 'No parcels could be checked');
  }

  if (next) {
    // The same for a retry of this job, so a retry does not start a second chain.
    const messageId = req.get('upstash-message-id') ?? Date.now();
    const deduplicationId = `check-${messageId}-${next}`.replace(/[^\w-]/g, '-');
    await publishJob('check-shipments', { after: next }, { deduplicationId });
  }
  res.json({ ...summary, more: Boolean(next) });
}

export async function runInvestigation(req, res) {
  res.json({ result: await investigateCase(req.valid.body.caseId) });
}
