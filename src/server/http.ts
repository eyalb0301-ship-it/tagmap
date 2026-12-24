import { NextResponse } from 'next/server';
import { z } from 'zod';
import { GameError } from '@/engine';

export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

/** Wraps a route handler: JSON out, known errors mapped to codes the client can translate, nothing cached. */
export function route<C>(fn: (req: Request, ctx: C) => Promise<unknown>) {
  return async (req: Request, ctx: C) => {
    const headers = { 'Cache-Control': 'no-store' };
    try {
      return NextResponse.json((await fn(req, ctx)) ?? { ok: true }, { headers });
    } catch (e) {
      if (e instanceof ApiError) return NextResponse.json({ error: e.code }, { status: e.status, headers });
      if (e instanceof GameError) {
        const status = e.code === 'not_member' || e.code === 'not_host' ? 403 : 409;
        return NextResponse.json({ error: e.code }, { status, headers });
      }
      if (e instanceof z.ZodError) return NextResponse.json({ error: 'invalid' }, { status: 400, headers });
      console.error('[tagmap]', e);
      return NextResponse.json({ error: 'server' }, { status: 500, headers });
    }
  };
}

export async function body<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  const text = await req.text();
  if (text.length > 64_000) throw new ApiError(413, 'invalid');
  let json: unknown;
  try {
    json = JSON.parse(text || '{}');
  } catch {
    throw new ApiError(400, 'invalid');
  }
  return schema.parse(json);
}

const hits = new Map<string, { n: number; until: number }>();

/** Per-instance fixed window. Enough to stop code guessing and accidental loops. */
export function limit(key: string, max: number, windowMs = 60_000) {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, h] of hits) if (h.until < now) hits.delete(k);
  const h = hits.get(key);
  if (!h || h.until < now) hits.set(key, { n: 1, until: now + windowMs });
  else if (++h.n > max) throw new ApiError(429, 'slow_down');
}

export const clientIp = (req: Request) => req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
