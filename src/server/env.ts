import 'server-only';
import { MemoryStore } from './memoryStore';
import type { Store } from './store';
import { SupabaseStore } from './supabaseStore';

// The second names are the ones Vercel's Supabase integration may use instead.
const e = process.env;
const url = e.NEXT_PUBLIC_SUPABASE_URL || e.SUPABASE_URL;
const anonKey = e.NEXT_PUBLIC_SUPABASE_ANON_KEY || e.SUPABASE_ANON_KEY || e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || e.SUPABASE_PUBLISHABLE_KEY;
const serviceKey = e.SUPABASE_SERVICE_ROLE_KEY || e.SUPABASE_SECRET_KEY;

/** All three or none: a half-configured project would fail in confusing ways mid-game. */
export const supabaseEnv = url && anonKey && serviceKey ? { url, anonKey, serviceKey } : null;

// On globalThis so dev-server reloads and separate route bundles share one instance.
const g = globalThis as unknown as { __tagmapStore?: Store };

export function store(): Store {
  if (!g.__tagmapStore) {
    if (!supabaseEnv && (url || anonKey || serviceKey)) {
      console.warn('[tagmap] Supabase is only partly configured, so the in-memory store is used. See .env.example.');
    }
    g.__tagmapStore = supabaseEnv ? new SupabaseStore(supabaseEnv.url, supabaseEnv.serviceKey) : new MemoryStore();
  }
  return g.__tagmapStore;
}
