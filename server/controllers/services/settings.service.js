import Settings from '../../models/Settings.js';

export const getSettings = () => Settings.load();

// Changes only the settings sent, so two admins editing different ones
// do not undo each other.
export async function updateSettings(changes, userId) {
  await Settings.load();
  return Settings.findOneAndUpdate(
    { _id: 'global' },
    { $set: { ...changes, updatedBy: userId } },
    { returnDocument: 'after', runValidators: true },
  );
}
