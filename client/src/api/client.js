import axios from 'axios';

// Relative URL: the Vite proxy (local) or vercel.json (live) forwards /api.
export const api = axios.create({ baseURL: '/api', timeout: 10_000 });
