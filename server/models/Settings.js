import mongoose from 'mongoose';
import { CLEAR_CAUSES, TRANSLATED_LANGUAGES } from './constants.js';
import { pence } from './fields.js';

const clockTime = { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ };

// One document for the whole app. Defaults come from business-rules.md.
const settingsSchema = new mongoose.Schema(
  {
    _id: { type: String, enum: ['global'], default: 'global' },
    silentParcelHours: { type: Number, min: 1, default: 48 },
    highValuePence: { ...pence, default: 5000 },
    incidentMinParcels: { type: Number, min: 2, default: 5 },
    incidentWindowHours: { type: Number, min: 1, default: 24 },
    approvalTimeoutMinutes: { type: Number, min: 1, default: 60 },
    quietHoursStart: { ...clockTime, default: '21:00' },
    quietHoursEnd: { ...clockTime, default: '08:00' },
    maxMessagesPerDelivery: { type: Number, min: 1, default: 3 },
    pilotMode: { type: Boolean, default: true },
    // After the pilot: the causes that need no approval, the most of them in a day, and
    // whether the holding message goes out. All off until an admin chooses them.
    autoCauses: { type: [{ type: String, enum: CLEAR_CAUSES }], default: [] },
    autoDailyLimit: { type: Number, min: 1, default: 5 },
    holdingMessages: { type: Boolean, default: false },
    automationSince: Date, // when the pilot last ended
    offSwitch: { type: Boolean, default: false },
    // Languages a fluent speaker has checked. Customers get English for the others.
    checkedLanguages: { type: [{ type: String, enum: TRANSLATED_LANGUAGES }], default: [] },
    // Marks the database that holds real customers. Only setupLive.js sets it.
    liveData: { type: Boolean, default: false },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

// Returns the settings, creating them with the defaults the first time.
settingsSchema.statics.load = function () {
  return this.findOneAndUpdate(
    { _id: 'global' },
    {},
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  );
};

export default mongoose.model('Settings', settingsSchema);
