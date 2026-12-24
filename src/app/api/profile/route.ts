import { z } from 'zod';
import { nicknameSchema } from '@/engine';
import { ageOn, COUNTRIES, minAgeFor } from '@/lib/age';
import { requireUser } from '@/server/auth';
import { store } from '@/server/env';
import { ApiError, body, route } from '@/server/http';

export const GET = route(async (req) => {
  const u = await requireUser(req);
  return store().getProfile(u.id, u.isGuest);
});

const patch = z.object({
  nickname: nicknameSchema.optional(),
  age: z.object({ country: z.string().refine((c) => COUNTRIES.includes(c)), dob: z.string() }).optional(),
  optInStats: z.boolean().optional(),
  optInReplays: z.boolean().optional(),
  optInCommunity: z.boolean().optional(),
});

export const PATCH = route(async (req) => {
  const u = await requireUser(req);
  const { age, ...rest } = await body(req, patch);
  if (age) {
    // Checked here and forgotten: the date of birth is neither stored nor logged.
    const years = ageOn(age.dob);
    if (years === null) throw new ApiError(400, 'invalid');
    if (years < minAgeFor(age.country)) throw new ApiError(403, 'too_young');
  }
  return store().updateProfile(u.id, { ...rest, ...(age ? { ageVerified: true as const } : {}) });
});
