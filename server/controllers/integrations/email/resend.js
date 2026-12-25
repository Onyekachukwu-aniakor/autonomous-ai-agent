import { env } from '../../../config/env.js';

export const mode = env.EMAIL_TEST_TO ? 'test_address' : 'real';
export const replyDomain = env.RESEND_REPLY_DOMAIN;

const TIMEOUT_MS = 15_000;
const LOOK_BACK = 100;
const CLOCK_DIFFERENCE_MS = 60_000;

export async function api(method, path, body, headers) {
  const res = await fetch(new URL(path, 'https://api.resend.com'), {
    method,
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, ...(body && { 'content-type': 'application/json' }), ...headers },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await res.text();
  if (res.ok) return text ? JSON.parse(text) : {};

  let code;
  try {
    ({ name: code } = JSON.parse(text));
  } catch {
    // Not JSON, so there is only the status to report.
  }
  // Resend's own message can repeat the customer's address, so leave it out.
  const error = new Error(`Resend answered ${res.status}${code ? ` (${code})` : ''} to ${method} ${path.split('?')[0]}`);
  error.code = code;
  // Refused means it was certainly not sent. After a timeout or a 5xx we cannot
  // know, and a 409 means an earlier try with this key got through.
  error.refused = res.status < 500 && ![408, 409].includes(res.status);
  throw error;
}

// While testing, every email goes to one address of ours instead.
const recipient = (to) => env.EMAIL_TEST_TO ?? to.email;

export async function sendEmail({ to, replyTo, subject, text, key }) {
  const email = {
    from: `${env.RESEND_SENDER_NAME} <${env.RESEND_SENDER_EMAIL}>`,
    to: [recipient(to)],
    reply_to: replyTo,
    subject,
    text,
    tags: [{ name: 'key', value: key }],
  };
  // For 24 hours, the same key gives the same answer without a second email.
  const { id } = await api('POST', '/emails', email, { 'idempotency-key': key });
  return { messageId: id };
}

// Whether an email with this key was accepted, for when we were cut off before
// hearing the answer. The list has no tags, so likely emails are opened one by one.
export async function findSentEmail({ to, key, triedAt }) {
  const address = recipient(to).toLowerCase();
  const { data = [] } = await api('GET', `/emails?limit=${LOOK_BACK}`);
  const likely = data.filter(
    (e) => e.to?.some((t) => t.toLowerCase() === address) && new Date(e.created_at) >= triedAt - CLOCK_DIFFERENCE_MS,
  );
  for (const { id } of likely) {
    const { tags } = await api('GET', `/emails/${id}`);
    if (tags?.some((t) => t.name === 'key' && t.value === key)) return { messageId: id };
  }
  return null;
}

// The webhook says only that an email came. This gets the email itself.
export const getReceivedEmail = (id) => api('GET', `/emails/receiving/${encodeURIComponent(id)}?html_format=cid`);
