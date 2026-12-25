import { api } from './client.js';

export const login = async (values) => (await api.post('/auth/login', values)).data.user;
export const logout = () => api.post('/auth/logout');
export const changePassword = async (values) => (await api.post('/auth/password', values)).data.user;
export const getMe = async () => (await api.get('/auth/me')).data.user;
