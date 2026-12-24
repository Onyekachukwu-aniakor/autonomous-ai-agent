import { CLEAR_CAUSES } from './causeRules.js';
import { mentionsRefund } from './factCheck.js';

// Section 3 of business-rules.md. Returns every reason staff must look at the
// message first. An empty list means it can be sent automatically.
export function approvalReasons({ settings, totalPence, cause, english }) {
  return [
    settings.pilotMode && 'pilot',
    totalPence >= settings.highValuePence && 'high_value',
    !CLEAR_CAUSES.includes(cause) && 'unclear_cause',
    mentionsRefund(english) && 'refund',
  ].filter(Boolean);
}
