import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { connectDB } from '../config/db.js';
import app from '../server.js';

vi.mock('../config/db.js', () => ({ connectDB: vi.fn() }));

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('GET /api/health', () => {
  it('returns 200 when the database responds', async () => {
    connectDB.mockResolvedValue({ db: { admin: () => ({ ping: async () => ({ ok: 1 }) }) } });

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'connected' });
  });

  it('returns 503 without leaking details when the database is down', async () => {
    connectDB.mockRejectedValue(new Error('secret-host unreachable'));

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'degraded', database: 'disconnected' });
  });
});

describe('error handling', () => {
  it('returns JSON 404 for unknown routes', async () => {
    const res = await request(app).get('/api/nope');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Route not found' });
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{bad');

    expect(res.status).toBe(400);
  });
});
