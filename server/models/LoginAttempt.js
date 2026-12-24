import mongoose from 'mongoose';

// Counts sign-in tries per email and time window. Kept in MongoDB because
// Vercel instances do not share memory. Expired counts delete themselves.
const loginAttemptSchema = new mongoose.Schema({
  _id: String, // "email:window number"
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, expires: 0 },
});

export default mongoose.model('LoginAttempt', loginAttemptSchema);
