import { env } from '../../config/env.js';
import { SESSION_COOKIE } from '../../middleware/auth.js';
import * as authService from '../services/auth.service.js';

// httpOnly hides the cookie from page scripts; strict stops other sites using it.
const cookieOptions = {
  httpOnly: true,
  sameSite: 'strict',
  secure: env.NODE_ENV === 'production',
  path: '/api',
};

const publicUser = ({ _id, name, email, role }) => ({ _id, name, email, role });

export async function login(req, res) {
  const { token, user } = await authService.login(req.valid.body);
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: authService.SESSION_MS });
  res.json({ user: publicUser(user) });
}

export function logout(req, res) {
  res.clearCookie(SESSION_COOKIE, cookieOptions);
  res.status(204).end();
}

export function getMe(req, res) {
  res.json({ user: publicUser(req.user) });
}
