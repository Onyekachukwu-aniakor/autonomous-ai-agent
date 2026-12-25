import { createHash, createHmac } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { env } from '../config/env.js';
import app from '../server.js';
import { useDatabase } from './helpers/useDatabase.js';

useDatabase();

const body = '{"eventId": "evt_1",  "trackingNumber": "T1", "note": "late \u2013 snow"}'; // odd spacing: must be checked as sent

const post = (path, headers, content = body) =>
  request(app).post(path).set({ 'Content-Type': 'application/json', ...headers }).send(content);
const hmac = (secret, content, encoding) =>
  createHmac('sha256', secret).update(content).digest(encoding);

describe('carrier webhook', () => {
  const signed = (content = body, secret = env.CARRIER_WEBHOOK_SECRET) => ({
    'x-carrier-signature': hmac(secret, content, 'hex'),
  });
  const path = '/api/webhooks/carrier';

  it('accepts a correct signature', async () => {
    expect((await post(path, signed())).status).toBe(200);
  });

  it('rejects missing, wrong and tampered requests', async () => {
    expect((await post(path, {})).status).toBe(401);
    expect((await post(path, { 'x-carrier-signature': 'abc' })).status).toBe(401);
    expect((await post(path, signed(body, env.ZENDESK_WEBHOOK_SECRET))).status).toBe(401);
    expect((await post(path, signed(), body.replace('evt_1', 'evt_2'))).status).toBe(401);
  });

  it('checks the signature before parsing the body', async () => {
    expect((await post(path, {}, '{bad')).status).toBe(401);
    expect((await post(path, signed('{bad'), '{bad')).status).toBe(400);
  });
});

describe('zendesk webhook', () => {
  const timestamp = '2026-12-24T10:00:00Z';
  const path = '/api/webhooks/zendesk';
  const sign = (content) => ({
    'x-zendesk-webhook-signature-timestamp': timestamp,
    'x-zendesk-webhook-signature': hmac(env.ZENDESK_WEBHOOK_SECRET, timestamp + content, 'base64'),
  });
  const signed = sign(body);

  it('accepts a correct signature', async () => {
    const event = JSON.stringify({ id: 'e1', type: 'zen:event-type:ticket.created', detail: { id: 'a'.repeat(24) } });
    expect((await post(path, sign(event), event)).body).toEqual({ result: 'ignored' }); // tickets are not in Zendesk
    expect((await post(path, signed)).status).toBe(400); // signed, but not a ticket event
  });

  it('rejects missing, tampered and re-dated requests', async () => {
    const redated = { ...signed, 'x-zendesk-webhook-signature-timestamp': '2026-12-25T10:00:00Z' };

    expect((await post(path, {})).status).toBe(401);
    expect((await post(path, signed, '{}')).status).toBe(401);
    expect((await post(path, redated)).status).toBe(401);
  });
});

describe('QStash jobs', () => {
  const path = '/api/jobs/check-shipments';
  const jobBody = '{ }';
  // Builds the token QStash sends, as described in the Upstash signature docs.
  const signed = ({ key = env.QSTASH_CURRENT_SIGNING_KEY, content = jobBody, url = path, expiresIn = 300 } = {}) => ({
    'upstash-signature': jwt.sign(
      { body: createHash('sha256').update(content).digest('base64url') },
      key,
      { issuer: 'Upstash', subject: new URL(url, env.SERVER_URL).href, expiresIn, notBefore: 0 },
    ),
  });

  it('accepts the current key, the next key and an empty body', async () => {
    expect((await post(path, signed(), jobBody)).status).toBe(200);
    expect((await post(path, signed({ key: env.QSTASH_NEXT_SIGNING_KEY }), jobBody)).status).toBe(200);
    expect((await post(path, signed({ content: '' }), '')).status).toBe(200);
  });

  it('rejects missing, forged, expired, tampered and misdirected requests', async () => {
    expect((await post(path, {}, jobBody)).status).toBe(401);
    expect((await post(path, signed({ key: 'someone-elses-key' }), jobBody)).status).toBe(401);
    expect((await post(path, signed({ expiresIn: -60 }), jobBody)).status).toBe(401);
    expect((await post(path, signed(), '{}')).status).toBe(401);
    expect((await post(path, signed({ url: '/api/jobs/other' }), jobBody)).status).toBe(401);
  });
});
