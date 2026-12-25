import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { env } from '../config/env.js';
import { createUser } from '../controllers/services/user.service.js';
import { errorHandler } from '../middleware/error.js';
import { requireRole } from '../middleware/role.js';
import User from '../models/User.js';
import app from '../server.js';
import { newUserSchema } from '../validators/user.validator.js';
import { useDatabase } from './helpers/useDatabase.js';

useDatabase();

const staff = { name: 'Ada', email: 'ada@example.com', role: 'agent', password: 'correct horse battery' };
const credentials = { email: staff.email, password: staff.password };

const login = (body) => request(app).post('/api/auth/login').send(body);
const me = (cookie) => request(app).get('/api/auth/me').set('Cookie', cookie ?? '');
const sign = (options = {}, secret = env.JWT_SECRET) =>
  jwt.sign({ version: 0 }, secret, { issuer: 'delivery-agent', audience: 'staff', expiresIn: 60, ...options });

let user;
beforeEach(async () => {
  user = await createUser(staff);
});

describe('login', () => {
  it('sets a protected cookie that identifies the user', async () => {
    const res = await login({ ...credentials, email: ' ADA@example.com ' });

    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ _id: user.id, name: 'Ada', email: staff.email, role: 'agent' });
    const [cookie] = res.headers['set-cookie'];
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);

    const who = await me(cookie);
    expect(who.status).toBe(200);
    expect(who.body.user.email).toBe(staff.email);
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const wrong = await login({ ...credentials, password: 'nope' });
    const unknown = await login({ ...credentials, email: 'nobody@example.com' });

    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
    expect(wrong.headers['set-cookie']).toBeUndefined();
  });

  it('rejects invalid input, including database operators', async () => {
    const res = await login({ email: { $ne: null }, password: { $ne: null } });

    expect(res.status).toBe(400);
    expect(res.body.details.map((d) => d.field)).toEqual(['body.email', 'body.password']);
    expect((await login()).status).toBe(400);
  });

  it('blocks an email after 10 tries, even with the right password', async () => {
    const tries = await Promise.all(
      Array.from({ length: 10 }, () => login({ ...credentials, password: 'nope' })),
    );
    expect(tries.every((r) => r.status === 401)).toBe(true);
    expect((await login(credentials)).status).toBe(429);
  }, 20_000);
});

describe('sessions', () => {
  it('rejects missing, forged, expired and unsigned tokens', async () => {
    const subject = user.id;
    const unsigned = sign({ subject, algorithm: 'none' }, '');
    const bad = [
      undefined,
      'session=rubbish',
      `session=${sign({ subject }, 'another-secret-that-is-long-enough')}`,
      `session=${sign({ subject, expiresIn: -1 })}`,
      `session=${unsigned}`,
    ];

    expect((await me(`session=${sign({ subject })}`)).status).toBe(200);
    for (const cookie of bad) expect((await me(cookie)).status).toBe(401);
  });

  it('stops working as soon as the user is removed', async () => {
    const [cookie] = (await login(credentials)).headers['set-cookie'];
    await User.deleteOne({ _id: user.id });

    expect((await me(cookie)).status).toBe(401);
  });

  it('logout clears the cookie', async () => {
    const res = await request(app).post('/api/auth/logout');

    expect(res.status).toBe(204);
    expect(res.headers['set-cookie'][0]).toMatch(/^session=;.*Expires=Thu, 01 Jan 1970/);
  });
});

describe('changing your own password', () => {
  const newPassword = 'a brand new password';
  const change = (cookie, body) => request(app).post('/api/auth/password').set('Cookie', cookie ?? '').send(body);
  const signIn = async () => (await login(credentials)).headers['set-cookie'][0];

  it('keeps this login, ends the others and replaces the password', async () => {
    const [here, elsewhere] = [await signIn(), await signIn()];
    const res = await change(here, { currentPassword: staff.password, newPassword });

    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/hash|\$2/i);
    expect((await me(res.headers['set-cookie'][0])).status).toBe(200);
    expect((await me(elsewhere)).status).toBe(401);
    expect((await login(credentials)).status).toBe(401);
    expect((await login({ ...credentials, password: newPassword })).status).toBe(200);
  });

  it('needs a login, the current password and a long enough new one', async () => {
    const cookie = await signIn();
    expect((await change(undefined, { currentPassword: staff.password, newPassword })).status).toBe(401);
    expect((await change(cookie, { currentPassword: 'wrong', newPassword })).status).toBe(400);
    expect((await change(cookie, { currentPassword: staff.password, newPassword: 'short' })).status).toBe(400);
    expect((await login(credentials)).status).toBe(200);
  });

  it('limits guesses at the current password', async () => {
    const cookie = await signIn();
    await Promise.all(Array.from({ length: 10 }, () => change(cookie, { currentPassword: 'wrong', newPassword })));
    expect((await change(cookie, { currentPassword: staff.password, newPassword })).status).toBe(429);
  }, 20_000);
});

describe('roles', () => {
  const as = (role) => {
    const roleApp = express();
    roleApp.use((req, res, next) => {
      if (role) req.user = { role };
      next();
    });
    roleApp.get('/', requireRole('admin'), (req, res) => res.json({ ok: true }));
    roleApp.use(errorHandler);
    return request(roleApp).get('/');
  };

  it('lets only the named roles through', async () => {
    expect((await as('admin')).status).toBe(200);
    expect((await as('agent')).status).toBe(403);
    expect((await as(undefined)).status).toBe(403);
  });
});

describe('new users', () => {
  it('stores a hash, never the password, and refuses a repeated email', async () => {
    const saved = await User.findById(user.id).select('+passwordHash');

    expect(saved.passwordHash).toMatch(/^\$2/);
    expect(JSON.stringify(saved)).not.toContain(staff.password);
    await expect(createUser(staff)).rejects.toMatchObject({ status: 409 });
  });

  it('refuses short passwords and unknown roles', () => {
    expect(newUserSchema.safeParse(staff).success).toBe(true);
    expect(newUserSchema.safeParse({ ...staff, password: 'short' }).success).toBe(false);
    expect(newUserSchema.safeParse({ ...staff, password: 'é'.repeat(40) }).success).toBe(false);
    expect(newUserSchema.safeParse({ ...staff, role: 'owner' }).success).toBe(false);
  });
});
