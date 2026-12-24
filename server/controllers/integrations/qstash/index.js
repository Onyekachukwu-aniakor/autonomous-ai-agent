import { createHash } from 'node:crypto';
import { Client } from '@upstash/qstash';
import jwt from 'jsonwebtoken';
import { env } from '../../../config/env.js';

const client = new Client({ baseUrl: env.QSTASH_URL, token: env.QSTASH_TOKEN });
const jobUrl = (name, server = env.SERVER_URL) => new URL(`/api/jobs/${name}`, server).href;

// QStash cannot reach a server on this computer, so locally we send the job
// ourselves, signed the same way. Nothing is retried.
let localJobs = Promise.resolve(); // one at a time
function sendLocally(url, body) {
  const sign = () =>
    jwt.sign({ body: createHash('sha256').update(body).digest('base64url') }, env.QSTASH_CURRENT_SIGNING_KEY, {
      issuer: 'Upstash',
      subject: url,
      expiresIn: '5m',
      notBefore: 0,
    });
  localJobs = localJobs
    .then(() => fetch(url, { method: 'POST', headers: { 'upstash-signature': sign() }, body }))
    .then(async (res) => console.log(`Local job ${url}: ${res.status} ${await res.text()}`))
    .catch((error) => console.error(`Local job ${url} failed:`, error.message));
}

// QStash ignores a repeated deduplicationId for a limited time only, so every
// job must also be safe to run twice.
export async function publishJob(name, body, { deduplicationId, flowControl, notBefore } = {}) {
  const url = jobUrl(name);
  const later = notBefore > new Date();
  if (new URL(url).hostname === 'localhost') {
    if (!later) return sendLocally(url, JSON.stringify(body));
    return console.log(`Local job ${name} is for ${notBefore.toISOString()}. Run "npm run check-now" after that.`);
  }
  await client.publishJSON({
    url,
    body,
    deduplicationId,
    flowControl,
    ...(later && { notBefore: Math.ceil(notBefore.getTime() / 1000) }),
    retries: 3,
    failureCallback: jobUrl('failed'),
  });
}

// Using a fixed ID replaces the schedule instead of adding another.
export async function scheduleJob(name, cron, server) {
  const { scheduleId } = await client.schedules.create({
    scheduleId: name,
    destination: jobUrl(name, server),
    cron,
    body: '{}',
    retries: 2,
    failureCallback: jobUrl('failed', server),
  });
  return scheduleId;
}
