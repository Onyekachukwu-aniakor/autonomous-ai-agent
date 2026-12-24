import { AppError } from '../../config/errors.js';

// The signature checks work, but processing arrives in phase 6 (carrier) and
// phase 9 (Zendesk). An error is honest: a 200 would tell the sender the event
// was handled, and it would be lost.
export function notBuiltYet() {
  throw new AppError(501, 'Signature accepted, but this event is not processed yet');
}
