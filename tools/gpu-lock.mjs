// One browser on the GPU at a time. Every tool that launches Chrome (tests, capture, compress,
// evalpiece, shot) runs inside withGpuLock(), so parallel sessions and bots queue instead of
// stacking captures on the card. The lock is a file in tools/.gpu.lock holding who took it; the
// holder refreshes its mtime every 5 s, so a lock older than 30 s belongs to a crashed holder and
// is taken over.
//   await withGpuLock('capture 406-dot-swirl', async () => { ... });
import { openSync, closeSync, writeSync, readFileSync, readdirSync, statSync, unlinkSync, utimesSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ROOT } from './browser.mjs';

export const LOCK_FILE = join(ROOT, 'tools', '.gpu.lock');
const STALE_MS = 30_000, HEARTBEAT_MS = 5_000;

// every checkout of this repository (the main one and the worktrees under .claude/worktrees) shares one GPU: a fresh
// lock in any of them is waited for before this one is taken
export function otherLocks() {
  const m = ROOT.replace(/\\/g, '/').match(/^(.*)\/\.claude\/worktrees\/[^/]+$/);
  const main = m ? m[1] : ROOT, roots = [main];
  try { for (const d of readdirSync(join(main, '.claude', 'worktrees'))) roots.push(join(main, '.claude', 'worktrees', d)); } catch {}
  return roots.map((r) => join(r, 'tools', '.gpu.lock')).filter((f) => resolve(f) !== resolve(LOCK_FILE));
}
function busyElsewhere() {
  for (const f of otherLocks()) {
    try { if (Date.now() - statSync(f).mtimeMs <= STALE_MS) { let who = '?'; try { who = JSON.parse(readFileSync(f, 'utf8')).note ?? '?'; } catch {} return `${who} (${f})`; } } catch {}
  }
  return null;
}

let held = 0;   // re-entrant within one process: a tool that holds the lock may call another that asks for it
// timeoutMs: how long to wait for the lock; holdMs: how long a holder may keep it (then its work is failed and the lock
// released, so one hung or endless capture cannot block every other bot); file: a private lock for tests
export async function withGpuLock(note, fn, { timeoutMs = 30 * 60_000, holdMs = 20 * 60_000, file = LOCK_FILE } = {}) {
  if (held > 0) { held++; try { return await fn(); } finally { held--; } }
  const t0 = Date.now();
  let announced = false;
  const lockFile = file;
  for (;;) {
    const elsewhere = lockFile === LOCK_FILE ? busyElsewhere() : null;
    if (elsewhere) {
      if (!announced) { console.log(`[gpu-lock] GPU busy in another checkout with "${elsewhere}", waiting`); announced = true; }
      if (Date.now() - t0 > timeoutMs) throw new Error(`gpu-lock: gave up waiting after ${Math.round(timeoutMs / 1000)} s`);
      await new Promise((r) => setTimeout(r, 1000));
      continue;
    }
    try {
      const fd = openSync(lockFile, 'wx');
      writeSync(fd, JSON.stringify({ pid: process.pid, note, started: new Date().toISOString() }));
      closeSync(fd);
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let st = null;
      try { st = statSync(lockFile); } catch { continue; }           // vanished between the two calls: retry
      if (Date.now() - st.mtimeMs > STALE_MS) { try { unlinkSync(lockFile); } catch {} continue; }
      if (!announced) {
        let who = '?'; try { who = JSON.parse(readFileSync(lockFile, 'utf8')).note ?? '?'; } catch {}
        console.log(`[gpu-lock] GPU busy with "${who}", waiting`);
        announced = true;
      }
      if (Date.now() - t0 > timeoutMs) throw new Error(`gpu-lock: gave up waiting after ${Math.round(timeoutMs / 1000)} s`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  const beat = setInterval(() => { try { const now = new Date(); utimesSync(lockFile, now, now); } catch {} }, HEARTBEAT_MS);
  let holdTimer = null;
  const release = () => { clearInterval(beat); clearTimeout(holdTimer); held = 0; try { unlinkSync(lockFile); } catch {} };
  process.once('exit', release);
  held = 1;
  const mins = holdMs >= 60_000 ? `${Math.round(holdMs / 60_000)} min` : `${(holdMs / 1000).toFixed(1)} s`;
  const tooLong = new Promise((_, reject) => { holdTimer = setTimeout(() => reject(new Error(`gpu-lock: "${note}" held the GPU for ${mins} and was stopped so other captures can run (one capture is at most 120 frames; split long work)`)), holdMs); });
  try { return await Promise.race([fn(), tooLong]); } finally { release(); }
}
