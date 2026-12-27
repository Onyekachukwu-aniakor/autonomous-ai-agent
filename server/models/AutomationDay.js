import mongoose from 'mongoose';

// The routine messages released without approval on one UK day, for the daily limit.
const automationDaySchema = new mongoose.Schema({
  _id: String, // YYYY-MM-DD
  keys: [String],
});

export default mongoose.model('AutomationDay', automationDaySchema);
