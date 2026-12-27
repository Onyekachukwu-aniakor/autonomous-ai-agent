import { z } from 'zod';
import { CLEAR_CAUSES, TRANSLATED_LANGUAGES } from '../models/constants.js';

const wholeNumber = (min, max) => z.number().int().min(min).max(max);
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 21:00');

// Strict, so a misspelled setting is reported instead of silently ignored.
export const settingsBody = z
  .strictObject({
    silentParcelHours: wholeNumber(1, 720),
    highValuePence: wholeNumber(0, 100_000_000),
    incidentMinParcels: wholeNumber(2, 1000),
    incidentWindowHours: wholeNumber(1, 720),
    approvalTimeoutMinutes: wholeNumber(1, 10_080),
    quietHoursStart: clockTime,
    quietHoursEnd: clockTime,
    maxMessagesPerDelivery: wholeNumber(1, 20),
    pilotMode: z.boolean(),
    autoCauses: z.array(z.enum(CLEAR_CAUSES)).transform((causes) => [...new Set(causes)]),
    autoDailyLimit: wholeNumber(1, 1000),
    holdingMessages: z.boolean(),
    offSwitch: z.boolean(),
    checkedLanguages: z.array(z.enum(TRANSLATED_LANGUAGES)).transform((codes) => [...new Set(codes)]),
  })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, 'Send at least one setting to change');
