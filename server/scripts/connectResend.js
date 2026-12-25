import { env } from '../config/env.js';
import { api } from '../controllers/integrations/email/resend.js';
import { EMAIL_EVENTS } from '../controllers/services/inbox.service.js';
import { saveToEnv } from './saveToEnv.js';

// Tells Resend where to send customers' replies and reports of emails that did not
// arrive, and saves the secret it signs them with in server/.env. Safe to run again.
async function connect(server) {
  const { data: domains } = await api('GET', '/domains?limit=100');
  if (!domains.length) console.log('Warning: no domain has been added in Resend yet');
  for (const { name, status, capabilities } of domains) {
    console.log(`Domain ${name}: ${status}, sending ${capabilities?.sending}, receiving ${capabilities?.receiving}`);
  }

  const settings = { endpoint: new URL('/api/webhooks/resend', server).href, events: EMAIL_EVENTS };
  const { data: webhooks } = await api('GET', '/webhooks?limit=100');
  const existing = webhooks.find((w) => w.endpoint === settings.endpoint);
  if (existing) await api('PATCH', `/webhooks/${existing.id}`, { ...settings, status: 'enabled' });
  const { id } = existing ?? (await api('POST', '/webhooks', settings));
  const { signing_secret: secret } = await api('GET', `/webhooks/${id}`);

  saveToEnv('RESEND_WEBHOOK_SECRET', secret);
  console.log(`${existing ? 'Updated' : 'Created'}: Resend will send email events to ${settings.endpoint}`);
  console.log('The signing secret is saved in server/.env. Copy it to the Vercel server project too.');
}

const server = process.argv[2];
try {
  if (!server?.startsWith('https://')) throw new Error('Give the public address: npm run connect-resend -- https://your-server.vercel.app');
  if (!env.RESEND_API_KEY) throw new Error('Add RESEND_API_KEY to server/.env first');
  await connect(server);
} catch (error) {
  console.error(error.code === 'restricted_api_key' ? 'This API key can only send. Create one with "Full access" in Resend.' : error.message);
  process.exitCode = 1;
}
