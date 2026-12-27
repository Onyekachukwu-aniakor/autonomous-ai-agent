import mongoose from 'mongoose';
import Customer from '../models/Customer.js';
import { buildIndexes } from '../models/index.js';
import Order from '../models/Order.js';
import Settings from '../models/Settings.js';
import User from '../models/User.js';

// The parts of an address that say which database it is. The password may differ.
function place(uri) {
  const { host, pathname } = new URL(uri);
  return { host: host.toLowerCase(), name: decodeURIComponent(pathname.slice(1)) };
}

export function checkLiveAddress(liveUri, testUri) {
  if (!liveUri) throw new Error('Add LIVE_MONGODB_URI to server/.env first');
  if (!URL.canParse(liveUri) || !/^mongodb(\+srv)?:/.test(liveUri)) throw new Error('LIVE_MONGODB_URI is not a MongoDB connection string');
  if (/[<>]/.test(decodeURIComponent(liveUri))) throw new Error('LIVE_MONGODB_URI still has a placeholder in < >. Put the real value there, without the < and >');
  const live = place(liveUri);
  // Without a name, MongoDB would quietly use one called "test".
  if (!live.name) throw new Error('Put a database name after the address, such as .mongodb.net/delivery_live');
  if (live.host === place(testUri).host) throw new Error('LIVE_MONGODB_URI is on the same cluster as the test database. Use the new one');
  return live;
}

// What the live database takes from the test one: how to work, and who may log in.
export async function readSetup() {
  const settings = await Settings.findById('global').select('-_id -__v -createdAt -updatedAt -updatedBy -liveData').lean();
  // Logins made before the "active" field existed do not have it, and still work.
  const admins = await User.find({ role: 'admin', active: { $ne: false } }).select('+passwordHash -_id -__v -createdAt -updatedAt').lean();
  if (!admins.length) throw new Error('The test database has no active admin to copy');
  return { settings: settings ?? {}, admins };
}

// Safe to run again: it never changes settings or logins that are already there.
export async function writeSetup({ settings, admins }) {
  await buildIndexes();
  const existing = await Settings.findById('global').lean();
  if (!existing?.liveData && ((await Customer.exists({})) || (await Order.exists({})))) {
    throw new Error('That database already has customers or orders and is not marked as live, so nothing was changed');
  }
  if (!existing) await Settings.create({ ...settings, liveData: true });
  else if (!existing.liveData) await Settings.updateOne({ _id: 'global' }, { liveData: true });
  let added = 0;
  for (const admin of admins) {
    const { upsertedCount } = await User.updateOne({ email: admin.email }, { $setOnInsert: admin }, { upsert: true, runValidators: true });
    added += upsertedCount;
  }
  return { adminsAdded: added };
}

// For scripts that make up data, so they can never run among real customers.
export async function refuseOnLive() {
  if (await Settings.exists({ _id: 'global', liveData: true })) {
    throw new Error(`"${mongoose.connection.name}" holds real customers, so this script will not run there`);
  }
}
