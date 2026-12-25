import { env } from '../../../config/env.js';
import * as brevo from './brevo.js';
import * as fake from './fakeEmail.js';

// The rest of the app imports email from here. Brevo is used as soon as its
// settings are present.
export const email = env.BREVO_API_KEY ? brevo : fake;
