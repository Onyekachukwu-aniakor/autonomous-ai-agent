import { env } from '../../../config/env.js';

export const name = 'zendesk';

const SCOPE = 'tickets:read tickets:write users:read webhooks:read webhooks:write';
const TOKEN_SECONDS = 3600;
const TIMEOUT_MS = 15_000;
const MAX_COMMENT_PAGES = 10;

const base = () => `https://${env.ZENDESK_SUBDOMAIN}.zendesk.com`;

async function request(method, path, { body, token } = {}) {
  const res = await fetch(new URL(path, base()), {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.ok) return res.json();
  // The answer can repeat what we sent, so keep customer details out of the error.
  const error = new Error(`Zendesk answered ${res.status} to ${method} ${path.split('?')[0]}`);
  error.status = res.status;
  throw error;
}

// Only a shortcut: a new server instance simply asks for another token.
let login = null;
async function getToken() {
  if (login && login.expiresAt > Date.now()) return login.token;
  const { access_token: token, expires_in: seconds = TOKEN_SECONDS } = await request('POST', '/oauth/tokens', {
    body: {
      grant_type: 'client_credentials',
      client_id: env.ZENDESK_CLIENT_ID,
      client_secret: env.ZENDESK_CLIENT_SECRET,
      scope: SCOPE,
      expires_in: TOKEN_SECONDS,
    },
  });
  login = { token, expiresAt: Date.now() + (seconds - 60) * 1000 };
  return token;
}

export async function api(method, path, body) {
  try {
    return await request(method, path, { body, token: await getToken() });
  } catch (error) {
    if (error.status !== 401 || !login) throw error;
    login = null; // the token was cancelled early, so ask for one more
    return request(method, path, { body, token: await getToken() });
  }
}

let ownId = null;
export async function getOwnUser() {
  const { user } = await api('GET', '/api/v2/users/me');
  ownId = user.id;
  return user;
}

// The agent's login belongs to a real admin, who may also reply by hand. Those
// replies come through the web page, not the API, and count as staff.
function authorOf({ author_id: author, via }, requesterId, roles) {
  if (author === ownId) return via?.channel === 'web' ? 'staff' : 'agent';
  return author === requesterId || roles.get(author) === 'end-user' ? 'customer' : 'staff';
}

async function getComments(ticketId, requesterId) {
  const comments = [];
  let path = `/api/v2/tickets/${ticketId}/comments?include=users&page[size]=100`;
  for (let page = 0; path && page < MAX_COMMENT_PAGES; page += 1) {
    const { comments: found, users = [], meta, links } = await api('GET', path);
    const roles = new Map(users.map((user) => [user.id, user.role]));
    comments.push(
      ...found.map((c) => ({
        author: authorOf(c, requesterId, roles),
        public: c.public,
        body: c.body,
        createdAt: new Date(c.created_at),
      })),
    );
    const next = meta?.has_more ? new URL(links.next) : null;
    path = next && next.pathname + next.search; // always on our own account's address
  }
  return comments;
}

async function toTicket(ticket, users = []) {
  if (!ownId) await getOwnUser();
  const requester = users.find((user) => user.id === ticket.requester_id);
  return {
    id: String(ticket.id),
    externalId: ticket.external_id,
    requester: requester && { name: requester.name, email: requester.email },
    subject: ticket.subject,
    status: ticket.status,
    comments: await getComments(ticket.id, ticket.requester_id),
  };
}

export async function getTicket(ticketId) {
  try {
    const { ticket, users } = await api('GET', `/api/v2/tickets/${encodeURIComponent(ticketId)}?include=users`);
    return await toTicket(ticket, users);
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

export async function findTicketByExternalId(externalId) {
  const { tickets } = await api('GET', `/api/v2/tickets?external_id=${encodeURIComponent(externalId)}`);
  // If there are ever two, always the same one.
  const [first] = tickets.sort((a, b) => a.id - b.id);
  return first ? toTicket(first) : null;
}

export async function createTicket({ externalId, requester, subject, privateNote }) {
  const { ticket } = await api('POST', '/api/v2/tickets', {
    ticket: { external_id: externalId, requester, subject, comment: { body: privateNote, public: false } },
  });
  return toTicket(ticket);
}

async function update(ticketId, changes) {
  const { ticket } = await api('PUT', `/api/v2/tickets/${encodeURIComponent(ticketId)}`, { ticket: changes });
  return { id: String(ticket.id), status: ticket.status };
}

export const addPrivateNote = (ticketId, body) => update(ticketId, { comment: { body, public: false } });

export const addPublicReply = (ticketId, body) => update(ticketId, { status: 'pending', comment: { body, public: true } });

// A ticket needs an assignee before it can be solved.
export async function solveTicket(ticketId) {
  const { ticket } = await api('GET', `/api/v2/tickets/${encodeURIComponent(ticketId)}`);
  if (!ownId) await getOwnUser();
  return update(ticketId, { status: 'solved', ...(!ticket.assignee_id && { assignee_id: ownId }) });
}
