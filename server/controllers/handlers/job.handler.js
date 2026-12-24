import { AppError } from '../../config/errors.js';

// Jobs arrive in phase 6. An error makes QStash report the job as failed,
// instead of recording work that never happened as done.
export function notBuiltYet() {
  throw new AppError(501, 'Signature accepted, but this job does not exist yet');
}
