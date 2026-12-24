import { connectDB } from '../config/db.js';
import { AppError } from '../config/errors.js';

// Vercel can start a fresh instance for any request, so connect on demand.
export async function requireDatabase(req, res, next) {
  try {
    await connectDB();
  } catch (error) {
    console.error('Database connection failed:', error.name);
    throw new AppError(503, 'The database is unavailable. Please try again shortly');
  }
  next();
}
