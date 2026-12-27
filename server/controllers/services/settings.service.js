import Settings from '../../models/Settings.js';
import { clearAlert } from './alert.service.js';

export const getSettings = () => Settings.load();

// Changes only the settings sent, so two admins editing different ones
// do not undo each other.
export async function updateSettings(changes, userId) {
  await Settings.load();
  const endsPilot = changes.pilotMode === false;
  const settings = await Settings.findOneAndUpdate(
    { _id: 'global' },
    { $set: { ...changes, updatedBy: userId, ...(endsPilot && { automationSince: new Date() }) } },
    { returnDocument: 'after', runValidators: true },
  );
  if (endsPilot) await clearAlert('automation_stopped');
  return settings;
}
