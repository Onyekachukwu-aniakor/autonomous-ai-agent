import { createHmac, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { AppError } from '../config/errors.js';

// Signatures cover the exact bytes sent, so keep the body unparsed.
export const rawBody = express.raw({ type: () => true, limit: '1mb' });

// An empty request leaves req.body unset.
export const bodyBytes = (req) => (Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));

export function hmacMatches({ secret, content, signature, encoding }) {
  if (!signature) return false;
  const hmac = createHmac('sha256', secret);
  for (const part of content) hmac.update(part);
  const expected = Buffer.from(hmac.digest(encoding));
  const received = Buffer.from(signature);
  // Constant-time comparison, so response times reveal nothing about the signature.
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export const invalidSignature = () => new AppError(401, 'Invalid signature');

// Runs after the signature check, so unverified input is never parsed.
export function parseVerifiedJson(req, res, next) {
  const text = bodyBytes(req).toString('utf8');
  try {
    req.body = text ? JSON.parse(text) : {};
  } catch {
    throw new AppError(400, 'The request body is not valid JSON');
  }
  next();
}
