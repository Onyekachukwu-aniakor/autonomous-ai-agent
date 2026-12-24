import { env } from '../config/env.js';
import { bodyBytes, hmacMatches, invalidSignature } from './signature.js';

// Our own format for the fake carrier. Replace the header name and encoding
// when the real carrier is chosen.
export function verifyCarrier(req, res, next) {
  const valid = hmacMatches({
    secret: env.CARRIER_WEBHOOK_SECRET,
    content: [bodyBytes(req)],
    signature: req.get('x-carrier-signature'),
    encoding: 'hex',
  });
  if (!valid) throw invalidSignature();
  next();
}
