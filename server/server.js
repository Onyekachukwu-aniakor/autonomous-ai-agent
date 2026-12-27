import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { requireAuth } from './middleware/auth.js';
import { requireDatabase } from './middleware/database.js';
import { errorHandler, notFound } from './middleware/error.js';
import alertRoutes from './routes/alert.routes.js';
import approvalRoutes from './routes/approval.routes.js';
import authRoutes from './routes/auth.routes.js';
import caseRoutes from './routes/case.routes.js';
import customerRoutes from './routes/customer.routes.js';
import healthRoutes from './routes/health.routes.js';
import incidentRoutes from './routes/incident.routes.js';
import jobRoutes from './routes/job.routes.js';
import metricsRoutes from './routes/metrics.routes.js';
import orderRoutes from './routes/order.routes.js';
import settingsRoutes from './routes/settings.routes.js';
import shipmentRoutes from './routes/shipment.routes.js';
import ticketRoutes from './routes/ticket.routes.js';
import userRoutes from './routes/user.routes.js';
import webhookRoutes from './routes/webhook.routes.js';

const app = express();

app.use(helmet());

// Signature-checked routes stay above express.json(), because they need the
// raw request body.
app.use('/api/webhooks', webhookRoutes);
app.use('/api/jobs', jobRoutes);

app.use(express.json({ limit: '500kb' })); // room for a spreadsheet of 200 parcels
app.use(cookieParser());

app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);

// Checked here rather than in each route file, so a new route cannot forget it.
const staffOnly = [requireDatabase, requireAuth];
app.use('/api/cases', staffOnly, caseRoutes);
app.use('/api/customers', staffOnly, customerRoutes);
app.use('/api/approvals', staffOnly, approvalRoutes);
app.use('/api/alerts', staffOnly, alertRoutes);
app.use('/api/incidents', staffOnly, incidentRoutes);
app.use('/api/metrics', staffOnly, metricsRoutes);
app.use('/api/settings', staffOnly, settingsRoutes);
app.use('/api/orders', staffOnly, orderRoutes);
app.use('/api/shipments', staffOnly, shipmentRoutes);
app.use('/api/tickets', staffOnly, ticketRoutes);
app.use('/api/users', staffOnly, userRoutes);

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
