// Capture a piece on the real GPU: PNG frames through the engine's exact readback, then ffmpeg.
//   node tools/capture.mjs sketches/line-geometry/406-dot-swirl [--frames 0:27] [--tier master] [--seed 3] [--fps 10] [--video] [--param name=value ...] [--out dir]
//     [--inputs rec.json]   replay a recording made in the preview (a file next to the piece); without it a capture uses
//                           the piece's scripted inputs (document "inputs"), so scroll- and pointer-driven pieces capture deterministically
//     [--caps bot|none]     a ceiling over the tier's budgets (guard.js CAPS; bot: 6M particles, 4 GB, 4096 px, the default): a
//                           capture nobody watches cannot ask the card for more. --caps none lifts it (the integrator's own runs).
//     [--allow-long]        more than 120 frames in one capture (the GPU lock is held for the whole capture: keep them short)
// Writes <sketch>/renders/frame_000.png … and render.gif (+ render.mp4 / render.webm with --video).
// A capture fails (non-zero) on a shader or GPU error, and when the guard stops it: frames far past the budget three times
// in a row (WATCHDOG.captureStopMs), instead of holding the card at full load.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readdirSync, unlinkSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { startServer, findBrowser, ROOT } from './browser.mjs';
import { withGpuLock } from './gpu-lock.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : dflt; };

// "0:12" (a range, end excluded), "0:120:10" (with a step), "0,60,150", or mixed: "0:12,60,150"
function parseFrames(s) {
  if (s == null || s === '') return null;
  const out = [];
  for (const part of String(s).split(',')) {
    if (part.includes(':')) { const [a, b, st = 1] = part.split(':').map(Number); for (let f = a; f < b; f += st) out.push(f); }
    else if (part.trim() !== '') out.push(Number(part));
  }
  if (out.some((f) => !Number.isFinite(f))) throw new Error(`--frames: cannot read "${s}" (use 0:12, 0,60,150 or 0:12,60,150)`);
  return out;
}

// one browser on the GPU at a time: every capture waits for the GPU lock (re-entrant, so compress can call it)
export async function capture(opts) {
  return withGpuLock(`capture ${relative(ROOT, opts.sketch).split('\\').join('/')}`, () => captureLocked(opts));
}
export const MAX_FRAMES = 120;
async function captureLocked({ sketch, frames = null, tier = 'master', seed = null, fps = null, video = false, outDir = null, headed = false, params = {}, probe = false, delay = 0, offscreen = false, caps = 'bot', allowLong = false }) {
  const server = await startServer();
  const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: headed ? false : 'new', protocolTimeout: 1800000,
    args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--no-first-run', '--mute-audio'] });
  const page = await browser.newPage();
  // a shader that fails to compile or a GPU validation error must fail the capture, not leave a blank frame that looks fine
  const gpuErrors = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    console.log('  [browser]', text.split('\n')[0]);
    if (/\[wgsl error\]|uncaptured GPU error|Error while parsing WGSL|Invalid (ShaderModule|RenderPipeline|ComputePipeline|BindGroup)/.test(text)) gpuErrors.push(text.split('\n')[0]);
  });
  page.on('pageerror', (e) => { console.log('  [page error]', e.message); gpuErrors.push(`page error: ${e.message}`); });
  const rel = relative(ROOT, sketch).replace(/\\/g, '/');
  const extra = Object.entries(params).map(([k, v]) => `&p.${k}=${encodeURIComponent(v)}`).join('');
  const url = `${server.url}/${rel}/index.html?capture=1&tier=${tier}${caps && caps !== 'none' ? `&caps=${caps}` : ''}${seed != null ? `&seed=${seed}` : ''}${extra}${offscreen ? '&offscreen=1' : ''}${opt('inputs', null) ? `&inputs=${encodeURIComponent(opt('inputs'))}` : ''}${opt('flags', '') ? '&' + opt('flags', '') : ''}`;
  await page.goto(url);
  await page.waitForFunction(() => window.__piece != null, { timeout: 120000 });
  const info = await page.evaluate(() => window.__piece.info());
  frames ??= Array.from({ length: info.loop || 1 }, (_, i) => i);
  if (frames.length > MAX_FRAMES && !allowLong) {
    await browser.close(); server.close();
    throw new Error(`capture: ${frames.length} frames asked; one capture takes at most ${MAX_FRAMES} (the GPU lock is held for all of it). Capture a window (--frames 0:${MAX_FRAMES}) or spot frames (--frames 0:12,60,150); --allow-long for an integrator's run.`);
  }
  fps ??= info.fps;
  outDir = resolve(outDir ?? join(sketch, 'renders'));
  mkdirSync(outDir, { recursive: true });
  for (const f of readdirSync(outDir)) if (/^frame_\d+\.png$/.test(f)) unlinkSync(join(outDir, f));
  const t0 = Date.now();
  if (probe) {   // no files: just per-frame statistics from the engine's readback
    const stats = await page.evaluate((list, d) => window.__piece.probeFrames(list, d), frames, delay);
    await browser.close(); server.close();
    return { stats, info };
  }
  const CHUNK = 24;
  for (let i = 0; i < frames.length; i += CHUNK) {
    const chunk = frames.slice(i, i + CHUNK);
    let pngs;
    try { pngs = await page.evaluate((list) => window.__piece.renderFrames(list), chunk); }
    catch (e) {   // the guard stopped it, or the piece threw: fail the capture with the reason, not a blank frame
      const msg = String(e.message).replace(/^.*?(\[guard\]|BudgetError|Error):?\s*/s, '').split('\n')[0];
      await browser.close(); server.close();
      throw new Error(`capture stopped at frame ${chunk[0]}: ${msg}`);
    }
    chunk.forEach((f, k) => writeFileSync(join(outDir, `frame_${String(f).padStart(3, '0')}.png`), Buffer.from(pngs[k], 'base64')));
    process.stdout.write(`\r  ${Math.min(i + CHUNK, frames.length)}/${frames.length} frames`);
  }
  const prof = await page.evaluate(() => window.__piece.info().profiler);
  console.log(`\n  ${frames.length} frames in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${info.width}x${info.height} tier ${info.tier}; gpu ms last frame: ${JSON.stringify(prof)}`);
  await browser.close(); server.close();
  // assemble with ffmpeg (on PATH)
  const pattern = join(outDir, 'frame_%03d.png');
  const first = frames[0];
  const run = (out, extra) => spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-start_number', String(first), '-i', pattern, ...extra, out], { stdio: 'inherit' });
  // the gif is a preview, not a master: at most 640 px wide, 1-bit pieces keep their pixels (no scaling when small)
  const gifScale = info.width > 640 ? 'scale=640:-1:flags=lanczos,' : '';
  run(join(outDir, 'render.gif'), ['-vf', `${gifScale}split[s0][s1];[s0]palettegen=max_colors=256:stats_mode=diff[p];[s1][p]paletteuse=dither=none`, '-loop', '0']);
  if (video) {
    run(join(outDir, 'render.mp4'), ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'slow', '-movflags', '+faststart', '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2']);
    run(join(outDir, 'render.webm'), ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-b:v', '0', '-crf', '24']);
  }
  if (gpuErrors.length) {
    console.error(`\n  CAPTURE FAILED: ${gpuErrors.length} GPU / shader error(s); the frames may be blank or partial:\n    ${[...new Set(gpuErrors)].slice(0, 5).join('\n    ')}`);
    process.exitCode = 1;
  }
  return { outDir, frames: frames.length, info, errors: gpuErrors };
}

const isMain = process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  // the command line is read only when capture runs as a command (compress and recipes import it)
  const sketch = resolve(args.find((a) => !a.startsWith('--')) ?? '');
  if (!existsSync(join(sketch, 'index.html'))) { console.error('usage: node tools/capture.mjs <sketch dir> [--frames a:b] [--tier t] [--seed k] [--video]'); process.exit(1); }
  const piece = existsSync(join(sketch, 'piece.json')) ? JSON.parse(readFileSync(join(sketch, 'piece.json'), 'utf8')) : {};
  const params = {}; args.forEach((a, i) => { if (a === '--param') { const [k, v] = args[i + 1].split('='); params[k] = v; } });
  const r = await capture({ sketch, frames: parseFrames(opt('frames', piece.frames)), tier: opt('tier', 'master'), seed: opt('seed', null), fps: opt('fps', null) && +opt('fps'), video: args.includes('--video'), headed: args.includes('--headed'), params, outDir: opt('out', null), probe: args.includes('--probe'), delay: +opt('delay', 0), offscreen: args.includes('--offscreen'),
    caps: opt('caps', 'bot'), allowLong: args.includes('--allow-long') }).catch((e) => { console.error(`\n  CAPTURE FAILED: ${e.message}`); process.exit(1); });
  if (r.stats) { for (const st of r.stats) if (st.black > 0.08 || st.frame % 10 === 0) console.log(`  frame ${st.frame}: black ${st.black} mean ${st.mean}`); process.exit(0); }
  console.log(`  -> ${r.outDir}`);
}
