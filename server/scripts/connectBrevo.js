import { env } from '../config/env.js';
import { api } from '../controllers/integrations/email/brevo.js';

// Tells Brevo where to send customers' replies and reports of emails that did not
// arrive. Safe to run again: it updates what is already there.
const WEBHOOKS = [
  { type: 'inbound', path: '/api/webhooks/brevo/inbound', events: ['inboundEmailProcessed'], domain: env.BREVO_REPLY_DOMAIN },
  { type: 'transactional', path: '/api/webhooks/brevo/events', events: ['hardBounce', 'softBounce', 'blocked', 'invalid', 'spam'] },
];

async function connect(server) {
  for (const { type, path, events, domain } of WEBHOOKS) {
    const url = new URL(path, server).href;
    const settings = {
      url,
      description: 'Delivery delay agent',
      events,
      auth: { type: 'bearer', token: env.BREVO_WEBHOOK_SECRET },
      ...(domain && { domain }),
    };
    const { webhooks = [] } = await api('GET', `/v3/webhooks?type=${type}`).catch((error) => {
      if (error.code === 'document_not_found') return {}; // none yet
      throw error;
    });
    const existing = webhooks.find((w) => w.url === url);
    if (existing) await api('PUT', `/v3/webhooks/${existing.id}`, settings);
    else await api('POST', '/v3/webhooks', { ...settings, type });
    console.log(`${existing ? 'Updated' : 'Created'}: Brevo ${type} events go to ${url}`);
  }
}

const server = process.argv[2];
try {
  if (!server?.startsWith('https://')) throw new Error('Give the public address: npm run connect-brevo -- https://your-server.vercel.app');
  if (!env.BREVO_API_KEY) throw new Error('Add the BREVO_ settings to server/.env first');
  await connect(server);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
