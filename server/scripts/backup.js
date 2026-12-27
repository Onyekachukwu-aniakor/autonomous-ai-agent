import { homedir } from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { restoreBackup, saveBackup } from './backupFile.js';
import { checkLiveAddress } from './liveDatabase.js';

// npm run backup                  saves a copy of the live database on this computer
// npm run restore-backup -- FILE  puts one into the empty database in LIVE_MONGODB_URI
const [action, file] = process.argv.slice(2);
// Outside the project, because the copies hold customers' names and emails.
const folder = process.env.BACKUP_FOLDER?.trim() || path.join(homedir(), 'Delivery Agent Backups');
const total = (counts) => Object.values(counts).reduce((sum, count) => sum + count, 0);

try {
  if (action === 'restore' && !file) throw new Error('Say which file: npm run restore-backup -- "path to the file"');
  const liveUri = process.env.LIVE_MONGODB_URI?.trim();
  checkLiveAddress(liveUri, env.MONGODB_URI);
  await mongoose.connect(liveUri, { serverSelectionTimeoutMS: 10_000, autoIndex: false, autoCreate: false });

  if (action === 'restore') {
    const { counts, takenAt } = await restoreBackup(mongoose.connection, file);
    console.log(`Restored ${total(counts)} records from ${takenAt.toISOString()} into "${mongoose.connection.name}".`);
    console.log('The agent is switched off there. Check the waiting messages before switching it on in Settings.');
  } else {
    const saved = await saveBackup(mongoose.connection, folder);
    console.log(`Saved and checked ${total(saved.counts)} records from "${mongoose.connection.name}".`);
    console.log(saved.file);
  }
} catch (error) {
  console.error('Not finished.', error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
