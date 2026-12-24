import { AppError } from '../config/errors.js';

// validate({ body, params, query }) checks each part against a Zod schema.
// Handlers read the cleaned values from req.valid, never from req.body.
export const validate = (schemas) => (req, res, next) => {
  const valid = {};
  const details = [];

  for (const [part, schema] of Object.entries(schemas)) {
    const result = schema.safeParse(req[part]);
    if (result.success) {
      valid[part] = result.data;
    } else {
      details.push(
        ...result.error.issues.map((i) => ({ field: [part, ...i.path].join('.'), message: i.message })),
      );
    }
  }

  if (details.length) throw new AppError(400, 'Some of the information sent is not valid', details);

  req.valid = valid;
  next();
};
