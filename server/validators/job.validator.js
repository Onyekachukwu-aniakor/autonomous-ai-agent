import { z } from 'zod';
import { idParams } from './common.js';

export const checkShipmentsBody = z.strictObject({ after: idParams.shape.id.optional() });
export const investigateCaseBody = z.strictObject({ caseId: idParams.shape.id });
