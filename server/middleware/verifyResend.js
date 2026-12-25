import { env } from '../config/env.js';
import { bodyBytes, hmacMatches, invalidSignature } from './signature.js';

const MAX_AGE_SECONDS = 5 * 60;

// Resend signs with Svix: the ID, the time and the raw body, joined by dots. The
// header can hold several signatures while a secret is being replaced.
// https://docs.svix.com/receiving/verifying-payloads/how-manual
export function verifyResend(req, res, next) {
  const id = req.get('svix-id');
  const timestamp = req.get('svix-timestamp');
  const recent = Math.abs(Date.now() / 1000 - Number(timestamp)) <= MAX_AGE_SECONDS;
  const secret = env.RESEND_WEBHOOK_SECRET && Buffer.from(env.RESEND_WEBHOOK_SECRET.replace(/^whsec_/, ''), 'base64');
  const valid =
    Boolean(secret && id && timestamp) &&
    recent &&
    (req.get('svix-signature') ?? '').split(' ').some((part) => {
      const [version, signature] = part.split(',');
      return version === 'v1' && hmacMatches({ secret, content: [`${id}.${timestamp}.`, bodyBytes(req)], signature, encoding: 'base64' });
    });
  if (!valid) throw invalidSignature();
  next();
}
