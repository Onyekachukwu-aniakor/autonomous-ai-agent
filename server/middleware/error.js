import { AppError } from '../config/errors.js';

export function notFound(req, res) {
  res.status(404).json({ error: 'Route not found' });
}

// Express recognises error middleware by its four parameters.
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  const status = err.status ?? 500;
  // Unexpected server errors may contain private details, so only log those.
  const safeToShow = err instanceof AppError || status < 500;
  if (!safeToShow) console.error(err);

  res
    .status(status)
    .json({ error: safeToShow ? err.message : 'Something went wrong', details: err.details });
}
