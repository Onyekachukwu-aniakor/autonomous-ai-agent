import mongoose from 'mongoose';

// When each scheduled job last finished, so that silence can be noticed.
const jobRunSchema = new mongoose.Schema({
  _id: { type: String, required: true }, // the job's name
  lastFinishedAt: { type: Date, required: true },
});

export default mongoose.model('JobRun', jobRunSchema);
