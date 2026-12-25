import { z } from 'zod';

export const metricsQuery = z.strictObject({ days: z.coerce.number().int().min(1).max(3650).optional() });
