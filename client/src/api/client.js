import axios from 'axios';

// Relative URL: the Vite proxy (local) or vercel.json (live) forwards /api.
export const api = axios.create({ baseURL: '/api', timeout: 30_000 });

export const errorText = (error) =>
  error.response?.data?.error ?? 'We could not reach the server. Check your connection and try again.';
