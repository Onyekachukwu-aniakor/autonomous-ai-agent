import { readFileSync, writeFileSync } from 'node:fs';
import { env } from '../config/env.js';
import { api, getOwnUser } from '../controllers/integrations/helpdesk/zendesk.js';

// Tells the real Zendesk where to send its events, and saves the secret it signs
// them with in server/.env. Safe to run again.
const NAME = 'Delivery delay agent';
const EVENTS = ['ticket.created', 'ticket.comment_added', 'ticket.status_changed'].map((e) => `zen:event-type:${e}`);
const ENV_FILE = new URL('../.env', import.meta.url);

async function connect(server) {
  const user = await getOwnUser();
  if (user.role !== 'admin') throw new Error('The OAuth client must be created by a Zendesk admin');
  console.log(`Logged in to ${env.ZENDESK_SUBDOMAIN}.zendesk.com`);

  const endpoint = new URL('/api/webhooks/zendesk', server).href;
  const { webhooks } = await api('GET', '/api/v2/webhooks');
  let webhook = webhooks.find((w) => w.name === NAME && w.endpoint === endpoint);
  if (!webhook) {
    ({ webhook } = await api('POST', '/api/v2/webhooks', {
      webhook: { name: NAME, status: 'active', endpoint, http_method: 'POST', request_format: 'json', subscriptions: EVENTS },
    }));
  }
  const { signing_secret: signing } = await api('GET', `/api/v2/webhooks/${webhook.id}/signing_secret`);

  const line = `ZENDESK_WEBHOOK_SECRET=${signing.secret}`;
  const text = readFileSync(ENV_FILE, 'utf8');
  const pattern = /^ZENDESK_WEBHOOK_SECRET=.*$/m;
  writeFileSync(ENV_FILE, pattern.test(text) ? text.replace(pattern, () => line) : `${text.trimEnd()}\n${line}\n`);
  console.log(`Zendesk will send ticket events to ${endpoint}`);
  console.log('The signing secret is saved in server/.env. Copy it to the Vercel server project too.');
}

const server = process.argv[2];
try {
  if (!server?.startsWith('https://')) throw new Error('Give the public address: npm run connect-zendesk -- https://your-server.vercel.app');
  if (!env.ZENDESK_SUBDOMAIN) throw new Error('Add ZENDESK_SUBDOMAIN, ZENDESK_CLIENT_ID and ZENDESK_CLIENT_SECRET to server/.env first');
  await connect(server);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
