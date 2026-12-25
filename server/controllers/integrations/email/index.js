import { env } from '../../../config/env.js';
import * as fake from './fakeEmail.js';
import * as resend from './resend.js';

// The rest of the app imports email from here. Resend is used as soon as there is
// an address to send from.
export const email = env.RESEND_SENDER_EMAIL ? resend : fake;
