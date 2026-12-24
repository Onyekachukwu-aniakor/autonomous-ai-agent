import bcrypt from 'bcryptjs';
import { AppError } from '../../config/errors.js';
import User from '../../models/User.js';
import { HASH_ROUNDS } from './auth.service.js';

export const listUsers = () => User.find().select('-sessionVersion').sort({ name: 1, _id: 1 }).lean();

export async function createUser({ password, ...details }) {
  const passwordHash = await bcrypt.hash(password, HASH_ROUNDS);
  try {
    return await User.create({ ...details, passwordHash });
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, 'A user with this email already exists');
    throw error;
  }
}

// Staff are switched off, not deleted, so past approvals still show who decided.
export async function updateUser(id, { password, ...changes }, adminId) {
  const isSelf = adminId.equals(id);
  if (isSelf && (changes.active === false || changes.role === 'agent')) {
    throw new AppError(409, 'You cannot remove your own admin access. Ask another admin');
  }

  const update = { $set: changes };
  if (password) changes.passwordHash = await bcrypt.hash(password, HASH_ROUNDS);
  // Ends every session the person already has.
  if (password || changes.active === false) update.$inc = { sessionVersion: 1 };

  const user = await User.findByIdAndUpdate(id, update, { returnDocument: 'after', runValidators: true });
  if (!user) throw new AppError(404, 'User not found');
  return user;
}
