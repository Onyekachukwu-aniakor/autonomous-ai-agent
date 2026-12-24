import mongoose from 'mongoose';

const webhookEventSchema = new mongoose.Schema(
  {
    source: { type: String, required: true }, // for example 'fake-carrier' or 'zendesk'
    eventId: { type: String, required: true },
    payload: { type: mongoose.Schema.Types.Mixed, required: true },
    status: { type: String, enum: ['received', 'processed', 'ignored', 'failed'], default: 'received' },
    error: String,
    processedAt: Date,
  },
  { timestamps: true },
);

webhookEventSchema.index({ source: 1, eventId: 1 }, { unique: true });

export default mongoose.model('WebhookEvent', webhookEventSchema);
