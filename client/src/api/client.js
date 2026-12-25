import axios from 'axios';

// Relative URL: the Vite proxy (local) or vercel.json (live) forwards /api.
export const api = axios.create({ baseURL: '/api', timeout: 30_000 });

// The server's message, with what exactly is wrong if it says so.
export function errorText(error) {
  const { error: message, details } = error.response?.data ?? {};
  if (!message) return 'We could not reach the server. Check your connection and try again.';
  if (!details?.length) return message;
  return `${message}: ${details.map((detail) => detail.message ?? detail).join('. ')}`;
}

export const call = async (request) => (await request).data;
