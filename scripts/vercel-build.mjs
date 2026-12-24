/**
 * Build step on Vercel. Prepares the connected Supabase database, then builds.
 * Without a working database there is nothing to play online, so those screens are left out and the home screen says why.
 */
import { execSync, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';

if (!process.env.VERCEL) throw new Error('Only for Vercel: this may delete source folders. Use `npm run build` here.');
const root = join(import.meta.dirname, '..');
const build = (env = {}) => execSync('npm run build', { cwd: root, env: { ...process.env, ...env }, stdio: 'inherit' });

const db = spawnSync(process.execPath, ['scripts/setup-db.mjs'], { cwd: root, encoding: 'utf8', timeout: 120_000 });
console.log(db.stdout, db.stderr);
if (db.status === 0) {
  build();
} else {
  for (const d of ['api', 'play', 'j', 'create', 'join']) rmSync(join(root, 'src/app', d), { recursive: true });
  build({ NEXT_PUBLIC_NO_DATABASE: db.stdout?.trim().split('\n').pop() || 'timeout' });
}
