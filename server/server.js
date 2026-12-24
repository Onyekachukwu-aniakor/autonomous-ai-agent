import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { errorHandler, notFound } from './middleware/error.js';
import authRoutes from './routes/auth.routes.js';
import healthRoutes from './routes/health.routes.js';
import jobRoutes from './routes/job.routes.js';
import webhookRoutes from './routes/webhook.routes.js';

const app = express();

app.use(helmet());

// Signature-checked routes stay above express.json(), because they need the
// raw request body.
app.use('/api/webhooks', webhookRoutes);
app.use('/api/jobs', jobRoutes);

app.use(express.json());
app.use(cookieParser());

app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);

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
