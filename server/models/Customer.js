import mongoose from 'mongoose';

function isTimeZone(value) {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const customerSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    language: { type: String, default: 'en' },
    timeZone: {
      type: String,
      default: 'Europe/London',
      validate: { validator: isTimeZone, message: '{VALUE} is not a time zone' },
    },
    acceptsUpdates: { type: Boolean, default: true },
    // Who last changed that for the customer, and when.
    updatesChangedAt: Date,
    updatesChangedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    // Set when their personal data was removed: on request by an admin, or by the
    // time limit if erasedBy is empty. The record stays, so the figures still add up.
    erasedAt: Date,
    erasedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    erasedEmailIds: { type: [String], default: undefined }, // Resend's IDs, for its support team
  },
  { timestamps: true },
);

export default mongoose.model('Customer', customerSchema);
