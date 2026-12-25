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
  },
  { timestamps: true },
);

export default mongoose.model('Customer', customerSchema);
