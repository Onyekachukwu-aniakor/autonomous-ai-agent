import { api } from './client.js';

// 503 is a valid answer here: the server is up but the database is not.
export async function getHealth() {
  const { data } = await api.get('/health', {
    validateStatus: (status) => status === 200 || status === 503,
  });
  return data;
}
