import { createHash, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { bodyBytes, invalidSignature } from './signature.js';

// 17TRACK signs with SHA-256 of the raw body, a slash and our API key.
// https://plus.17track.net/docs/guides/webhooks
export function verify17track(req, res, next) {
  if (!env.TRACK17_API_KEY) throw invalidSignature();
  const expected = createHash('sha256').update(bodyBytes(req)).update(`/${env.TRACK17_API_KEY}`).digest();
  const received = Buffer.from(req.get('sign') ?? '', 'hex');
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) throw invalidSignature();
  next();
}
