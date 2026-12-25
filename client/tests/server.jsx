import { render } from '@testing-library/react';
import { AxiosError } from 'axios';
import { MemoryRouter } from 'react-router';
import App from '../src/App.jsx';
import { api } from '../src/api/client.js';
import AuthProvider from '../src/context/AuthProvider.jsx';

export const waiting = { approvals: 2, tickets: 1, problems: 0, offSwitch: false, emailMode: 'real' };
export const list = (...items) => ({ items, total: items.length, page: 1, limit: 20 });

// Opens a page of the whole app against a pretend server. `routes` gives the answer
// for each "METHOD /path": a value, or a function of the request, which may throw
// refuse(). Returns every request that was made.
export function open(path, { user, routes = {} }) {
  const requests = [];
  const answers = { 'GET /auth/me': () => (user ? { user } : refuse(401, 'Please log in')), 'GET /metrics/waiting': waiting, ...routes };
  api.defaults.adapter = async (config) => {
    const key = `${config.method.toUpperCase()} ${config.url}`;
    const request = { key, params: config.params, body: config.data && JSON.parse(config.data) };
    requests.push(request);
    const answer = (status, data) => ({ status, data, headers: {}, config });
    try {
      if (!(key in answers)) refuse(404, `The test has no answer for ${key}`);
      const found = answers[key];
      return answer(200, typeof found === 'function' ? found(request) : found);
    } catch (problem) {
      if (!problem.status) throw problem;
      throw new AxiosError('Refused', 'ERR_BAD_REQUEST', config, null, answer(problem.status, problem.data));
    }
  };
  render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
  return requests;
}

export function refuse(status, error, details) {
  throw { status, data: { error, details } };
}
