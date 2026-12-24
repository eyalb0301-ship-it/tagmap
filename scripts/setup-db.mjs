/**
 * Gets a connected Supabase project ready: creates the tables once, then plays through what a new guest needs.
 * Exits with 0 when online games can work. Otherwise the last line it prints is a short reason.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';

const dir = join(import.meta.dirname, '../supabase');
const env = process.env;
// Names used by Vercel's Supabase integration, old and new.
const url = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL;
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY;
const dbUrl = env.POSTGRES_URL_NON_POOLING || env.POSTGRES_URL;

async function createTables() {
  const at = new URL(dbUrl);
  const local = ['localhost', '127.0.0.1'].includes(at.hostname);
  // pg lets the address override `ssl`, which would drop the certificate check.
  for (const k of [...at.searchParams.keys()]) if (k.startsWith('ssl')) at.searchParams.delete(k);
  const db = new pg.Client({
    connectionString: at.href, connectionTimeoutMillis: 20_000,
    ssl: local ? false : { ca: readFileSync(join(dir, 'ca.pem'), 'utf8') },
  });
  await db.connect();
  try {
    await db.query('begin');
    // Two builds at once must not both create the tables.
    await db.query("select pg_advisory_xact_lock(hashtext('tagmap'))");
    const { rows } = await db.query("select to_regclass('public.lobby_state') is not null as ready");
    if (!rows[0].ready) await db.query(readFileSync(join(dir, 'migrations/0001_tagmap.sql'), 'utf8'));
    await db.query(readFileSync(join(dir, 'migrations/0002_hiders_see_themselves.sql'), 'utf8'));
    await db.query("notify pgrst, 'reload schema'");
    await db.query('commit');
    console.log(rows[0].ready ? 'Tables are already there.' : 'Tables created.');
  } finally {
    await db.end();
  }
}

const must = ({ data, error }, step) => {
  if (error) throw Object.assign(new Error(`${step}: ${error.message}`), { code: `${step}-${error.code ?? error.status ?? 'error'}` });
  return data;
};

async function tryGuest() {
  const auth = { persistSession: false, autoRefreshToken: false };
  const admin = createClient(url, serviceKey, { auth });
  const login = { email: `check-${randomUUID()}@guest.invalid`, password: randomBytes(24).toString('base64url') };
  const { user } = must(await admin.auth.admin.createUser({ ...login, email_confirm: true }), 'guest');
  try {
    const browser = createClient(url, anonKey, { auth });
    must(await browser.auth.signInWithPassword(login), 'signin');
    // The API picks up new tables a moment after they are created.
    for (let i = 0; ; i++) {
      const res = await admin.from('profiles').upsert({ id: user.id, is_guest: true });
      if (!res.error || i === 9) {
        must(res, 'tables');
        break;
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
  } finally {
    await admin.auth.admin.deleteUser(user.id);
  }
}

try {
  if (!url || !anonKey || !serviceKey || !dbUrl) throw Object.assign(new Error('Some Supabase settings are missing.'), { code: 'missing-settings' });
  await createTables();
  await tryGuest();
  console.log('Online games are ready.');
} catch (e) {
  // Never print the error object itself: it can carry connection details.
  console.error(String(e.message).replaceAll(dbUrl || '\0', '***'));
  console.log(String(e.code ?? 'error').replace(/[^\w-]/g, '').slice(0, 40));
  process.exitCode = 1;
}
