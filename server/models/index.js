import mongoose from 'mongoose';
import './AgentRun.js';
import './Alert.js';
import './Approval.js';
import './AutomationDay.js';
import './Customer.js';
import './DelayCase.js';
import './Incident.js';
import './JobRun.js';
import './LoginAttempt.js';
import './Order.js';
import './Outbox.js';
import './Settings.js';
import './Shipment.js';
import './Ticket.js';
import './User.js';
import './WebhookEvent.js';

// Builds every index and reports a failure, instead of continuing without the
// unique indexes that prevent duplicates. Not model.init(), which does nothing on a
// connection with autoIndex off, as the backup and live setup scripts have.
export async function buildIndexes() {
  await Promise.all(Object.values(mongoose.models).map((model) => model.createIndexes()));
}
