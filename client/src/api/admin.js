import { api, call } from './client.js';

export const getSettings = async () => (await call(api.get('/settings'))).settings;
export const saveSettings = async (changes) => (await call(api.patch('/settings', changes))).settings;

export const listUsers = async () => (await call(api.get('/users'))).users;
export const addUser = (values) => call(api.post('/users', values));
export const updateUser = (id, changes) => call(api.patch(`/users/${id}`, changes));

export const getMetrics = (params) => call(api.get('/metrics', { params }));
export const getDashboard = () => call(api.get('/metrics/dashboard'));
export const getAutomation = () => call(api.get('/metrics/automation'));
export const getWaiting = () => call(api.get('/metrics/waiting'));

export const listAlerts = () => call(api.get('/alerts', { params: { limit: 100 } }));
export const resolveAlert = (id) => call(api.post(`/alerts/${id}/resolve`));
