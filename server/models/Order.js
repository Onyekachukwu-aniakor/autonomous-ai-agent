import mongoose from 'mongoose';
import { pence } from './fields.js';

const { ObjectId } = mongoose.Schema.Types;

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true, trim: true },
    customer: { type: ObjectId, ref: 'Customer', required: true, index: true },
    items: [
      {
        _id: false,
        name: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1 },
        unitPricePence: { ...pence, required: true },
      },
    ],
    totalPence: { ...pence, required: true },
    currency: { type: String, enum: ['GBP'], default: 'GBP' },
    placedAt: { type: Date, required: true },
  },
  { timestamps: true },
);

export default mongoose.model('Order', orderSchema);
