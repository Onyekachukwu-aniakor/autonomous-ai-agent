import { env } from '../../../config/env.js';

export const mode = env.EMAIL_TEST_TO ? 'test_address' : 'real';
export const replyDomain = env.BREVO_REPLY_DOMAIN;

const TIMEOUT_MS = 15_000;
const LOOK_BACK = 100;
const DUPLICATE = ['duplicate_parameter', 'duplicate_request'];

export async function api(method, path, body) {
  const res = await fetch(new URL(path, 'https://api.brevo.com'), {
    method,
    headers: { accept: 'application/json', 'api-key': env.BREVO_API_KEY, ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await res.text();
  if (res.ok) return text ? JSON.parse(text) : {};

  let code;
  try {
    ({ code } = JSON.parse(text));
  } catch {
    // Not JSON, so there is only the status to report.
  }
  // Brevo's own message can repeat the customer's address, so leave it out.
  const error = new Error(`Brevo answered ${res.status}${code ? ` (${code})` : ''} to ${method} ${path.split('?')[0]}`);
  error.code = code;
  // Refused means it was certainly not sent. After a timeout or a 5xx we cannot know.
  error.refused = res.status < 500 && res.status !== 408;
  throw error;
}

// While testing, every email goes to one address of ours instead.
const recipient = (to) => (env.EMAIL_TEST_TO ? { email: env.EMAIL_TEST_TO } : to);

// retry: an earlier try with this key may already have worked.
export async function sendEmail({ to, replyTo, subject, text, key, retry = false }) {
  try {
    const { messageId } = await api('POST', '/v3/smtp/email', {
      sender: { email: env.BREVO_SENDER_EMAIL, name: env.BREVO_SENDER_NAME },
      to: [recipient(to)],
      replyTo: { email: replyTo },
      subject,
      textContent: text,
      tags: [key],
      headers: { idempotencyKey: key }, // Brevo remembers it for 30 minutes
    });
    return { messageId };
  } catch (error) {
    if (retry && DUPLICATE.includes(error.code)) return {};
    throw error;
  }
}

// Whether an email with this key was accepted, for when we were cut off before
// hearing the answer.
export async function findSentEmail({ to, key }) {
  const query = new URLSearchParams({ email: recipient(to).email, limit: LOOK_BACK, sort: 'desc' });
  const { transactionalEmails = [] } = await api('GET', `/v3/smtp/emails?${query}`);
  const found = transactionalEmails.find(({ tags }) => tags?.includes(key));
  return found ? { messageId: found.messageId } : null;
}
