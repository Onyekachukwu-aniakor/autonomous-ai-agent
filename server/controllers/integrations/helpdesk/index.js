import { env } from '../../../config/env.js';
import * as ownDesk from './ownDesk.js';
import * as zendesk from './zendesk.js';

// Where tickets live: our own database, unless Zendesk's settings are present.
export const helpdesk = env.ZENDESK_SUBDOMAIN ? zendesk : ownDesk;
