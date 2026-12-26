import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { FakeReceivedEmail, replyDomain } from '../controllers/integrations/email/fakeEmail.js';
import { handleEmailEvent } from '../controllers/services/inbox.service.js';
import DelayCase from '../models/DelayCase.js';
import Order from '../models/Order.js';
import Ticket from '../models/Ticket.js';
import '../models/index.js';
import { refuseOnLive } from './liveDatabase.js';

// Plays the part of a customer: answers the ticket's email, or writes a new one.
const [orderNumber, action] = process.argv.slice(2);

try {
  if (!['reply', 'email'].includes(action)) throw new Error('Use: npm run simulate-ticket -- DEMO-1006 reply (or email)');
  if (env.RESEND_SENDER_EMAIL) throw new Error('Real email is on, so reply from a real inbox instead');
  await connectDB();
  await refuseOnLive();
  const order = await Order.findOne({ orderNumber });
  const delayCase = order && (await DelayCase.findOne({ order, status: 'open' }).populate('customer'));
  const ticket = delayCase?.ticketId && (await Ticket.findById(delayCase.ticketId));
  if (!ticket) throw new Error('This order has no open case with a ticket');

  const to = action === 'reply' ? `ticket-${ticket.replyKey}@${replyDomain}` : `support@${replyDomain}`;
  const id = randomUUID();
  const email = {
    from: delayCase.customer.email,
    to: [to],
    subject: action === 'reply' ? `Re: ${ticket.subject}` : 'My parcel is late',
    text: 'Where is my parcel?',
    headers: { from: `${delayCase.customer.firstName} <${delayCase.customer.email}>` },
  };
  await FakeReceivedEmail.create({ _id: id, email });
  console.log(await handleEmailEvent({ type: 'email.received', data: { email_id: id } }));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
