import { AppError } from '../config/errors.js';

// Use after requireAuth.
export const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!roles.includes(req.user?.role)) {
      throw new AppError(403, 'You do not have permission to do this');
    }
    next();
  };
