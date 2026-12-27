import AutomationDay from '../../models/AutomationDay.js';
import Outbox from '../../models/Outbox.js';
import Settings from '../../models/Settings.js';
import { localDate } from '../policies/delayRules.js';
import { raiseAlert } from './alert.service.js';

const DAY = 24 * 60 * 60 * 1000;
// This many automatic messages going wrong within a day brings approval back.
export const STOP_AFTER = 3;

const today = () => localDate(new Date(), 'Europe/London');

export const countToday = async () => (await AutomationDay.findById(today()).lean())?.keys.length ?? 0;

// Counts a message towards today's limit, or answers false if the limit is reached.
// The limit is part of the update, so messages released together cannot pass it.
export async function takeSlot(key, limit) {
  if (await AutomationDay.exists({ keys: key })) return true; // counted before a crash
  const take = (options) =>
    AutomationDay.updateOne({ _id: today(), [`keys.${limit - 1}`]: { $exists: false } }, { $addToSet: { keys: key } }, options);
  try {
    await take({ upsert: true });
    return true;
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  // Today's record exists: it is full, or another message has just created it.
  return (await take()).matchedCount === 1;
}

async function stopAutomation(failures) {
  // Matching on pilotMode reports it once.
  const { modifiedCount } = await Settings.updateOne({ _id: 'global', pilotMode: false }, { $set: { pilotMode: true }, $unset: { updatedBy: 1 } });
  if (!modifiedCount) return;
  await raiseAlert(
    'automation_stopped',
    `${failures} automatic messages went wrong within a day, so pilot mode is on again and staff approve every message. Check those cases before ending the pilot again.`,
  );
}

// For an automatic message that bounced, was marked as spam or failed the last check.
// Safe to repeat.
export async function recordFailure(messageId) {
  await Outbox.updateOne({ _id: messageId, automatic: true, failedAt: null }, { failedAt: new Date() });
  const { automationSince } = await Settings.load();
  const since = new Date(Math.max(Date.now() - DAY, automationSince ?? 0));
  const failures = await Outbox.countDocuments({ automatic: true, failedAt: { $gte: since } });
  if (failures >= STOP_AFTER) await stopAutomation(failures);
}
