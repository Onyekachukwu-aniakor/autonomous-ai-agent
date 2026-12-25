import mongoose from 'mongoose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Answers the way Zendesk's documentation describes. No real account is used.
const ME = 1;
const CUSTOMER = 2;
const STAFF = 3;
const users = [
  { id: ME, role: 'admin', name: 'Agent', email: 'me@shop.test' },
  { id: CUSTOMER, role: 'end-user', name: 'Ada', email: 'ada@example.org' },
  { id: STAFF, role: 'agent', name: 'Sam', email: 'sam@shop.test' },
];
const ticket = { id: 77, external_id: 'case1', requester_id: CUSTOMER, subject: 'S', status: 'open', assignee_id: null };
const comment = (author_id, isPublic, body, channel = 'api') => ({ author_id, public: isPublic, body, created_at: '2027-01-01T10:00:00Z', via: { channel } });

let calls, answers, zendesk;
beforeEach(async () => {
  vi.stubEnv('ZENDESK_SUBDOMAIN', 'shop');
  vi.stubEnv('ZENDESK_CLIENT_ID', 'client');
  vi.stubEnv('ZENDESK_CLIENT_SECRET', 'very-secret');
  vi.resetModules();
  mongoose.deleteModel(/Fake|Ticket/); // loaded again with the modules
  calls = [];
  answers = {
    'POST /oauth/tokens': () => ({ access_token: `token${calls.length}`, token_type: 'bearer', expires_in: 3600 }),
    'GET /api/v2/users/me': () => ({ user: users[0] }),
    'GET /api/v2/tickets/77': () => ({ ticket, users }),
    'GET /api/v2/tickets/77/comments': () => ({ comments: [comment(ME, false, 'Note')], users, meta: { has_more: false } }),
    'GET /api/v2/tickets': () => ({ tickets: [] }),
    'POST /api/v2/tickets': () => ({ ticket }),
    'PUT /api/v2/tickets/77': ({ body }) => ({ ticket: { ...ticket, ...body.ticket } }),
  };
  vi.stubGlobal('fetch', async (url, { method, headers, body }) => {
    const { hostname, pathname, search } = new URL(url);
    const call = { method, hostname, pathname, search, auth: headers.authorization, body: body && JSON.parse(body) };
    calls.push(call);
    const result = answers[`${method} ${pathname}`]?.(call) ?? 404;
    return typeof result === 'number' ? new Response('{"error":"ada@example.org"}', { status: result }) : Response.json(result);
  });
  ({ helpdesk: zendesk } = await import('../controllers/integrations/helpdesk/index.js'));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const sent = (method, path) => calls.filter((c) => c.method === method && c.pathname === path);

describe('the real Zendesk', () => {
  it('is used once its settings are present, and logs in once', async () => {
    expect(zendesk.name).toBe('zendesk');
    await zendesk.getTicket('77');
    await zendesk.getTicket('77');
    const logins = sent('POST', '/oauth/tokens');
    expect(logins).toHaveLength(1);
    expect(logins[0]).toMatchObject({ hostname: 'shop.zendesk.com', body: { grant_type: 'client_credentials', client_id: 'client', client_secret: 'very-secret' } });
    expect(sent('GET', '/api/v2/tickets/77')[0].auth).toBe('Bearer token1');
  });

  it('tells the agent, staff and customer apart, even when the owner replies by hand', async () => {
    answers['GET /api/v2/tickets/77/comments'] = () => ({
      comments: [comment(ME, true, 'a'), comment(ME, true, 'b', 'web'), comment(STAFF, true, 'c', 'web'), comment(CUSTOMER, true, 'd', 'email')],
      users,
      meta: { has_more: false },
    });
    const found = await zendesk.getTicket('77');
    expect(found.comments.map((c) => c.author)).toEqual(['agent', 'staff', 'staff', 'customer']);
    expect(found).toMatchObject({ id: '77', externalId: 'case1', requester: { email: 'ada@example.org' }, status: 'open' });
    expect(found.comments[0].createdAt).toBeInstanceOf(Date);
  });

  it('reads every page of comments', async () => {
    answers['GET /api/v2/tickets/77/comments'] = ({ search }) =>
      search.includes('after')
        ? { comments: [comment(ME, true, 'two')], users, meta: { has_more: false } }
        : { comments: [comment(ME, true, 'one')], users, meta: { has_more: true }, links: { next: 'https://shop.zendesk.com/api/v2/tickets/77/comments?page[after]=x' } };
    expect((await zendesk.getTicket('77')).comments.map((c) => c.body)).toEqual(['one', 'two']);
  });

  it('opens a ticket with a private note, so the customer is not emailed', async () => {
    await zendesk.createTicket({ externalId: 'case1', requester: { name: 'Ada', email: 'ada@example.org' }, subject: 'S', privateNote: 'Snow' });
    expect(sent('POST', '/api/v2/tickets')[0].body.ticket).toMatchObject({ external_id: 'case1', requester: { email: 'ada@example.org' }, comment: { body: 'Snow', public: false } });
  });

  it('replies in public, and solves with an assignee', async () => {
    expect(await zendesk.addPublicReply('77', 'Hello')).toEqual({ id: '77', status: 'pending' });
    expect((await zendesk.solveTicket('77')).status).toBe('solved');
    const [reply, solve] = sent('PUT', '/api/v2/tickets/77');
    expect(reply.body.ticket).toEqual({ status: 'pending', comment: { body: 'Hello', public: true } });
    expect(solve.body.ticket).toEqual({ status: 'solved', assignee_id: ME });
  });

  it('returns null for a missing ticket, and logs in again if the token was cancelled', async () => {
    expect(await zendesk.getTicket('99')).toBeNull();
    let refused = false;
    answers['GET /api/v2/tickets/77'] = () => (refused ? { ticket, users } : ((refused = true), 401));
    expect((await zendesk.getTicket('77')).id).toBe('77');
    expect(sent('POST', '/oauth/tokens')).toHaveLength(2);
  });

  it('keeps customer details and secrets out of errors', async () => {
    answers['PUT /api/v2/tickets/77'] = () => 500;
    const error = await zendesk.addPublicReply('77', 'Hi').catch((e) => e);
    expect(error.message).toBe('Zendesk answered 500 to PUT /api/v2/tickets/77');
  });

  it('refuses to start with only part of the settings', async () => {
    vi.stubEnv('ZENDESK_CLIENT_SECRET', '');
    vi.resetModules();
    await expect(import('../config/env.js')).rejects.toThrow('ZENDESK_CLIENT_SECRET is missing');
  });
});
