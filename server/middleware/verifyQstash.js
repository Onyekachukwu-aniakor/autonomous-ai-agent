import { Receiver } from '@upstash/qstash';
import { env } from '../config/env.js';
import { bodyBytes, invalidSignature } from './signature.js';

const receiver = new Receiver({
  currentSigningKey: env.QSTASH_CURRENT_SIGNING_KEY,
  nextSigningKey: env.QSTASH_NEXT_SIGNING_KEY,
  devMode: false, // otherwise QSTASH_DEV would make it accept publicly known keys
});

export async function verifyQstash(req, res, next) {
  const signature = req.get('upstash-signature');
  if (!signature) throw invalidSignature();

  let valid = false;
  try {
    valid = await receiver.verify({
      signature,
      body: bodyBytes(req).toString('utf8'),
      // Built from our own setting, because the Host header can be forged.
      url: new URL(req.originalUrl, env.SERVER_URL).href,
    });
  } catch {
    // The receiver throws for a bad, expired or misdirected signature.
  }
  if (!valid) throw invalidSignature();
  next();
}
