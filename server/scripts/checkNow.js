import { publishJob } from '../controllers/integrations/qstash/index.js';

// Starts the scheduled check straight away, on the server named in SERVER_URL.
await publishJob('check-shipments', {});
