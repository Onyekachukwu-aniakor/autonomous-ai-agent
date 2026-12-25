import { createHash, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { invalidSignature } from './signature.js';

const digest = (text) => createHash('sha256').update(text).digest();

// Brevo does not sign its webhooks. It sends back the token we gave it.
// https://developers.brevo.com/docs/username-and-password-authentication
export function verifyBrevo(req, res, next) {
  const expected = env.BREVO_WEBHOOK_SECRET;
  const received = req.get('authorization') ?? '';
  // Hashed first, because a constant-time comparison needs equal lengths.
  if (!expected || !timingSafeEqual(digest(received), digest(`Bearer ${expected}`))) throw invalidSignature();
  next();
}
