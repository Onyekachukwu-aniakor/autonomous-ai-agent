import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { errorHandler, notFound } from './middleware/error.js';
import healthRoutes from './routes/health.routes.js';

const app = express();

app.use(helmet());

// Signature-checked routes (/api/webhooks, /api/jobs) go here, above
// express.json(), because they need the raw request body.

app.use(express.json());

app.use('/api/health', healthRoutes);

app.use(notFound);
app.use(errorHandler);

// Vercel and the tests import the app; only a direct run opens a port.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  app.listen(env.PORT, (error) => {
    if (error) throw error;
    console.log(`Server running on http://localhost:${env.PORT}`);
  });

  connectDB()
    .then(() => console.log('MongoDB connected'))
    .catch((error) => console.error('MongoDB connection failed:', error.name));
}

export default app;
