import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { checkLiveAddress, readSetup, writeSetup } from './liveDatabase.js';

// Prepares the separate database for real customers, named in LIVE_MONGODB_URI.
// It copies the settings and admin logins, and no customers, orders or tickets.
try {
  const liveUri = process.env.LIVE_MONGODB_URI?.trim();
  const live = checkLiveAddress(liveUri, env.MONGODB_URI);
  await connectDB();
  const setup = await readSetup();
  await mongoose.disconnect();

  await mongoose.connect(liveUri, { serverSelectionTimeoutMS: 10_000 });
  const { adminsAdded } = await writeSetup(setup);
  console.log(`"${live.name}" is ready for real customers. Admin logins added: ${adminsAdded}`);
} catch (error) {
  console.error('Not finished.', error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
