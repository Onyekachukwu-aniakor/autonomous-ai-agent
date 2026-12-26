import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { buildIndexes } from '../models/index.js';
import { refuseOnLive } from './liveDatabase.js';
import { seedDatabase } from './seedDatabase.js';

try {
  const { name } = await connectDB();
  await refuseOnLive();
  await buildIndexes();
  const result = await seedDatabase();
  console.log(`Sample data saved to "${name}":`, result);
} catch (error) {
  console.error('Seeding failed:', error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
