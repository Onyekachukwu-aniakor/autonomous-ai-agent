import * as settingsService from '../services/settings.service.js';

export async function getSettings(req, res) {
  res.json({ settings: await settingsService.getSettings() });
}

export async function updateSettings(req, res) {
  res.json({ settings: await settingsService.updateSettings(req.valid.body, req.user._id) });
}
