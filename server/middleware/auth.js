import { AppError } from '../config/errors.js';
import { getUserFromToken } from '../controllers/services/auth.service.js';

export const SESSION_COOKIE = 'session';

export async function requireAuth(req, res, next) {
  const user = await getUserFromToken(req.cookies?.[SESSION_COOKIE]);
  if (!user) throw new AppError(401, 'Please log in');
  req.user = user;
  // Staff pages show customer details, so nothing may keep a copy.
  res.set('Cache-Control', 'private, no-store');
  next();
}
