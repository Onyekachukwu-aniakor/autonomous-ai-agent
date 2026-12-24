import { scheduleJob } from '../controllers/integrations/qstash/index.js';

const server = process.argv[2];
if (!server?.startsWith('https://')) {
  console.error('Give the public address: npm run schedule -- https://your-server.vercel.app');
  process.exitCode = 1;
} else {
  await scheduleJob('check-shipments', '*/30 * * * *', server);
  console.log(`QStash will check shipments on ${server} every 30 minutes`);
}
