import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { email } from '../controllers/integrations/email/index.js';
import { handleIncomingEmails } from '../controllers/services/inbox.service.js';
import DelayCase from '../models/DelayCase.js';
import Order from '../models/Order.js';
import Ticket from '../models/Ticket.js';
import '../models/index.js';

// Plays the part of a customer: answers the ticket's email, or writes a new one.
const [orderNumber, action] = process.argv.slice(2);

try {
  if (!['reply', 'email'].includes(action)) throw new Error('Use: npm run simulate-ticket -- DEMO-1006 reply (or email)');
  await connectDB();
  const order = await Order.findOne({ orderNumber });
  const delayCase = order && (await DelayCase.findOne({ order, status: 'open' }).populate('customer'));
  const ticket = delayCase?.ticketId && (await Ticket.findById(delayCase.ticketId));
  if (!ticket) throw new Error('This order has no open case with a ticket');

  const to = action === 'reply' ? `ticket-${ticket.replyKey}@${email.replyDomain}` : `support@${email.replyDomain}`;
  const results = await handleIncomingEmails([
    {
      Uuid: [randomUUID()],
      From: { Name: delayCase.customer.firstName, Address: delayCase.customer.email },
      Recipients: [to],
      Subject: action === 'reply' ? `Re: ${ticket.subject}` : 'My parcel is late',
      RawTextBody: 'Where is my parcel?',
    },
  ]);
  console.log(results.join());
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
