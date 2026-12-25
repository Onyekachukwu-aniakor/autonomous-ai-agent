import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { AppError } from '../../config/errors.js';
import LoginAttempt from '../../models/LoginAttempt.js';
import User from '../../models/User.js';

export const SESSION_MS = 8 * 60 * 60 * 1000; // one working day
const MAX_ATTEMPTS = 10;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
export const HASH_ROUNDS = 12;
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
  jwt.sign({ version: user.sessionVersion }, env.JWT_SECRET, {
    ...JWT_OPTIONS,
    subject: user.id,
    algorithm: 'HS256',
    expiresIn: SESSION_MS / 1000,
  });

export async function login({ email, password }) {
  const attemptId = await countAttempt(email);

  const user = await User.findOne({ email }).select('+passwordHash');
  const matches = await bcrypt.compare(password, user?.passwordHash ?? PLACEHOLDER_HASH);
  if (!user || !matches || !user.active) throw new AppError(401, 'Email or password is incorrect');

  await LoginAttempt.deleteOne({ _id: attemptId });
  return { token: createSessionToken(user), user };
}

// Ends every other login this person has, and returns a token for this one.
export async function changePassword({ _id, email }, { currentPassword, newPassword }) {
  const attemptId = await countAttempt(email);
  const { passwordHash } = await User.findById(_id).select('+passwordHash').lean();
  // Not a 401, which would mean the login itself has ended.
  if (!(await bcrypt.compare(currentPassword, passwordHash))) throw new AppError(400, 'Your current password is incorrect');

  const changed = await User.findOneAndUpdate(
    { _id, passwordHash }, // an admin may have reset it meanwhile
    { $set: { passwordHash: await bcrypt.hash(newPassword, HASH_ROUNDS) }, $inc: { sessionVersion: 1 } },
    { returnDocument: 'after' },
  );
  if (!changed) throw new AppError(409, 'Your password was changed somewhere else. Please log in again');
  await LoginAttempt.deleteOne({ _id: attemptId });
  return { token: createSessionToken(changed), user: changed };
}

// Loads the user each time, so switching someone off, changing their role or
// resetting their password takes effect immediately, not when the token expires.
export async function getUserFromToken(token) {
  if (!token) return null;
  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { ...JWT_OPTIONS, algorithms: ['HS256'] });
  } catch {
    return null;
  }
  const user = await User.findById(payload.sub);
  return user?.active && user.sessionVersion === payload.version ? user : null;
}
