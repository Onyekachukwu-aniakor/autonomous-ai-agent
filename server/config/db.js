import mongoose from 'mongoose';
import { env } from './env.js';

let connecting = null;

// Safe to call on every request: Vercel reuses warm instances, so an open
// connection is shared, and a failed attempt is retried on the next call.
export async function connectDB() {
  if (mongoose.connection.readyState === 1) return mongoose.connection;

  connecting ??= mongoose
    .connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 })
    .finally(() => {
      connecting = null;
    });

  await connecting;
  return mongoose.connection;
}
