import mongoose from 'mongoose';

const webhookEventSchema = new mongoose.Schema(
  {
    source: { type: String, required: true }, // for example 'fake-carrier' or 'email'
    eventId: { type: String, required: true },
    payload: { type: mongoose.Schema.Types.Mixed, required: true },
    status: { type: String, enum: ['received', 'processed', 'ignored', 'failed'], default: 'received' },
    error: String,
    processedAt: Date,
  },
  { timestamps: true },
);

webhookEventSchema.index({ source: 1, eventId: 1 }, { unique: true });
// Raw webhook data is deleted after 30 days, as section 7 of business-rules.md says.
webhookEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export default mongoose.model('WebhookEvent', webhookEventSchema);
