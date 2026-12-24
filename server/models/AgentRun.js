import mongoose from 'mongoose';

const agentRunSchema = new mongoose.Schema(
  {
    delayCase: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DelayCase',
      required: true,
      index: true,
    },
    // LangGraph's saved-progress key. Unique, so a repeated job resumes the same run.
    threadId: { type: String, required: true, unique: true },
    status: {
      type: String,
      enum: ['queued', 'running', 'paused', 'completed', 'failed'],
      default: 'queued',
    },
    // Set while running. Once it passes, the run was cut off and may be taken over.
    leaseUntil: Date,
    attempts: { type: Number, default: 0 },
    model: String,
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    costUsd: { type: Number, default: 0 },
    steps: [
      { _id: false, name: { type: String, required: true }, detail: String, at: { type: Date, required: true } },
    ],
    // Also set on a completed run that had to manage without Claude.
    error: String,
    startedAt: Date,
    finishedAt: Date,
  },
  { timestamps: true },
);

export default mongoose.model('AgentRun', agentRunSchema);
