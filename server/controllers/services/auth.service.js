import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { AppError } from '../../config/errors.js';
import LoginAttempt from '../../models/LoginAttempt.js';
import User from '../../models/User.js';

export const SESSION_MS = 8 * 60 * 60 * 1000; // one working day
const MAX_ATTEMPTS = 10;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const HASH_ROUNDS = 12;
const JWT_OPTIONS = { issuer: 'delivery-agent', audience: 'staff' };

// The hash of a discarded random value. Compared when the email is unknown, so
// both kinds of failure take the same time. Keep its cost equal to HASH_ROUNDS.
const PLACEHOLDER_HASH = '$2b$12$VLUvvD2ZkNewYldLams6ReJduOw3TNYpAPh/xqEDTk8qsH3/C78Ky';

async function countAttempt(email) {
  const window = Math.floor(Date.now() / ATTEMPT_WINDOW_MS);
  const attempt = await LoginAttempt.findOneAndUpdate(
    { _id: `${email}:${window}` },
    {
      $inc: { count: 1 },
      $setOnInsert: { expiresAt: new Date((window + 1) * ATTEMPT_WINDOW_MS) },
    },
    { upsert: true, returnDocument: 'after' },
  );
  if (attempt.count > MAX_ATTEMPTS) {
    throw new AppError(429, 'Too many login attempts. Please try again in 15 minutes');
  }
  return attempt._id;
}

export const createSessionToken = (user) =>
  jwt.sign({}, env.JWT_SECRET, {
    ...JWT_OPTIONS,
    subject: user.id,
    algorithm: 'HS256',
    expiresIn: SESSION_MS / 1000,
  });

export async function login({ email, password }) {
  const attemptId = await countAttempt(email);

  const user = await User.findOne({ email }).select('+passwordHash');
  const matches = await bcrypt.compare(password, user?.passwordHash ?? PLACEHOLDER_HASH);
  if (!user || !matches) throw new AppError(401, 'Email or password is incorrect');

  await LoginAttempt.deleteOne({ _id: attemptId });
  return { token: createSessionToken(user), user };
}

// Loads the user each time, so removing someone or changing their role takes
// effect immediately instead of when their token expires.
export async function getUserFromToken(token) {
  if (!token) return null;
  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { ...JWT_OPTIONS, algorithms: ['HS256'] });
  } catch {
    return null;
  }
  return User.findById(payload.sub);
}

export async function createUser({ password, ...details }) {
  const passwordHash = await bcrypt.hash(password, HASH_ROUNDS);
  try {
    return await User.create({ ...details, passwordHash });
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, 'A user with this email already exists');
    throw error;
  }
}
