// One browser on the GPU at a time. Every tool that launches Chrome (tests, capture, compress,
// evalpiece, shot) runs inside withGpuLock(), so parallel sessions and bots queue instead of
// stacking captures on the card. The lock is a file in tools/.gpu.lock holding who took it; the
// holder refreshes its mtime every 5 s, so a lock older than 30 s belongs to a crashed holder and
// is taken over.
//   await withGpuLock('capture 406-dot-swirl', async () => { ... });
import { openSync, closeSync, writeSync, readFileSync, statSync, unlinkSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './browser.mjs';

export const LOCK_FILE = join(ROOT, 'tools', '.gpu.lock');
const STALE_MS = 30_000, HEARTBEAT_MS = 5_000;

let held = 0;   // re-entrant within one process: a tool that holds the lock may call another that asks for it
export async function withGpuLock(note, fn, { timeoutMs = 30 * 60_000 } = {}) {
  if (held > 0) { held++; try { return await fn(); } finally { held--; } }
  const t0 = Date.now();
  let announced = false;
  for (;;) {
    try {
      const fd = openSync(LOCK_FILE, 'wx');
      writeSync(fd, JSON.stringify({ pid: process.pid, note, started: new Date().toISOString() }));
      closeSync(fd);
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let st = null;
      try { st = statSync(LOCK_FILE); } catch { continue; }           // vanished between the two calls: retry
      if (Date.now() - st.mtimeMs > STALE_MS) { try { unlinkSync(LOCK_FILE); } catch {} continue; }
      if (!announced) {
        let who = '?'; try { who = JSON.parse(readFileSync(LOCK_FILE, 'utf8')).note ?? '?'; } catch {}
        console.log(`[gpu-lock] GPU busy with "${who}", waiting`);
        announced = true;
      }
      if (Date.now() - t0 > timeoutMs) throw new Error(`gpu-lock: gave up waiting after ${Math.round(timeoutMs / 1000)} s`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  const beat = setInterval(() => { try { const now = new Date(); utimesSync(LOCK_FILE, now, now); } catch {} }, HEARTBEAT_MS);
  const release = () => { clearInterval(beat); held = 0; try { unlinkSync(LOCK_FILE); } catch {} };
  process.once('exit', release);
  held = 1;
  try { return await fn(); } finally { release(); }
}
