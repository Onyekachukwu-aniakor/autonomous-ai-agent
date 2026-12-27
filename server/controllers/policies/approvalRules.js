import { CLEAR_CAUSES } from '../../models/constants.js';
import { mentionsRefund } from './factCheck.js';

// Section 3 of business-rules.md. Returns every reason staff must look at the
// message first. An empty list means it can be sent automatically, if today's limit
// has room.
export function approvalReasons({ settings, totalPence, cause, english }) {
  const clear = CLEAR_CAUSES.includes(cause);
  return [
    settings.pilotMode && 'pilot',
    totalPence >= settings.highValuePence && 'high_value',
    !clear && 'unclear_cause',
    !settings.pilotMode && clear && !settings.autoCauses.includes(cause) && 'not_automatic',
    mentionsRefund(english) && 'refund',
  ].filter(Boolean);
}
