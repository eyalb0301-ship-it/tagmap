import { z } from 'zod';

/** What the phone already holds, so the answer can leave it out. */
export const haveSchema = z.object({ key: z.string().max(80), sig: z.string().max(120).optional(), event: z.number(), chat: z.number().optional(), print: z.number().optional() });
