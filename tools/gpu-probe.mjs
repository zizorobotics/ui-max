// Probe what the GPU stack can do in a real browser, headless and headed:
// WebGPU adapter + limits + features, WebGL2 extensions, and a timing of a compute workload.
//   node tools/gpu-probe.mjs [--headed]
import puppeteer from 'puppeteer-core';
import { startServer, findBrowser } from './browser.mjs';
import { withGpuLock } from './gpu-lock.mjs';

const headed = process.argv.includes('--headed');
await withGpuLock('gpu-probe', async () => {
const server = await startServer();
const browser = await puppeteer.launch({
  executablePath: findBrowser(),
  headless: headed ? false : 'new',
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--no-first-run', '--mute-audio'],
});
const page = await browser.newPage();
await page.goto(`${server.url}/tools/blank.html`);
const result = await page.evaluate(async () => {
  const out = { webgpu: null, webgl2: null };
  try {
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
    if (adapter) {
      const info = adapter.info ?? {};
      const L = adapter.limits;
      out.webgpu = {
        vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description,
        features: [...adapter.features].sort(),
        limits: {
          maxTextureDimension2D: L.maxTextureDimension2D, maxBufferSize: L.maxBufferSize,
          maxStorageBufferBindingSize: L.maxStorageBufferBindingSize, maxComputeWorkgroupSizeX: L.maxComputeWorkgroupSizeX,
          maxComputeInvocationsPerWorkgroup: L.maxComputeInvocationsPerWorkgroup, maxComputeWorkgroupsPerDimension: L.maxComputeWorkgroupsPerDimension,
          maxColorAttachments: L.maxColorAttachments, maxBindGroups: L.maxBindGroups,
        },
      };
      // time a particle-sized compute: 4M float4 updates, 20 passes
      const device = await adapter.requestDevice();
      const N = 1 << 22;
      const buf = device.createBuffer({ size: N * 16, usage: GPUBufferUsage.STORAGE });
      const mod = device.createShaderModule({ code: `
        @group(0) @binding(0) var<storage, read_write> p: array<vec4f>;
        @compute @workgroup_size(256) fn main(@builtin(global_invocation_id) id: vec3u) {
          let i = id.x; if (i >= ${N}u) { return; }
          var v = p[i]; v = vec4f(sin(v.y + f32(i)), cos(v.x), v.z * 0.99 + 0.01, v.w + 1.0); p[i] = v; }` });
      const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: mod, entryPoint: 'main' } });
      const bg = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: buf } }] });
      const run = (passes) => {
        const enc = device.createCommandEncoder();
        for (let k = 0; k < passes; k++) { const c = enc.beginComputePass(); c.setPipeline(pipe); c.setBindGroup(0, bg); c.dispatchWorkgroups(N / 256); c.end(); }
        device.queue.submit([enc.finish()]);
        return device.queue.onSubmittedWorkDone();
      };
      await run(2);
      const t0 = performance.now(); await run(20); const ms = performance.now() - t0;
      out.webgpu.computeBench = { particles: N, passes: 20, ms: +ms.toFixed(1), updatesPerSecond: +(N * 20 / (ms / 1000) / 1e9).toFixed(2) + ' G/s' };
    }
  } catch (e) { out.webgpu = { error: String(e) }; }
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    out.webgl2 = {
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      floatColor: !!gl.getExtension('EXT_color_buffer_float'), floatLinear: !!gl.getExtension('OES_texture_float_linear'),
      maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE), maxDrawBuffers: gl.getParameter(gl.MAX_DRAW_BUFFERS),
      maxTransformFeedback: gl.getParameter(gl.MAX_TRANSFORM_FEEDBACK_SEPARATE_ATTRIBS),
    };
  } catch (e) { out.webgl2 = { error: String(e) }; }
  return out;
});
console.log(JSON.stringify(result, null, 2));
await browser.close();
server.close();
});
