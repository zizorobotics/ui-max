// Adapter / device negotiation, canvas configuration, device-loss recovery, error reporting.

const WANTED_FEATURES = ['timestamp-query', 'float32-filterable', 'float32-blendable', 'shader-f16',
  'indirect-first-instance', 'rg11b10ufloat-renderable', 'bgra8unorm-storage', 'dual-source-blending'];

export class EngineError extends Error {}

export async function acquireDevice({ powerPreference = 'high-performance', debug = false, onLost } = {}) {
  if (!navigator.gpu) throw new EngineError('WebGPU is not available in this browser');
  const adapter = await navigator.gpu.requestAdapter({ powerPreference });
  if (!adapter) throw new EngineError('no WebGPU adapter (GPU blocklisted, or hardware acceleration off)');
  const features = WANTED_FEATURES.filter((f) => adapter.features.has(f));
  // ask for the adapter's real limits where they matter: big particle buffers, big textures
  const L = adapter.limits;
  const requiredLimits = {
    maxBufferSize: L.maxBufferSize, maxStorageBufferBindingSize: L.maxStorageBufferBindingSize,
    maxTextureDimension2D: L.maxTextureDimension2D, maxComputeWorkgroupStorageSize: L.maxComputeWorkgroupStorageSize,
    maxComputeInvocationsPerWorkgroup: L.maxComputeInvocationsPerWorkgroup, maxComputeWorkgroupSizeX: L.maxComputeWorkgroupSizeX,
    maxStorageBuffersPerShaderStage: L.maxStorageBuffersPerShaderStage, maxColorAttachmentBytesPerSample: L.maxColorAttachmentBytesPerSample,
  };
  const device = await adapter.requestDevice({ requiredFeatures: features, requiredLimits, label: 'ui-design engine' });
  const info = adapter.info ?? {};
  device.addEventListener('uncapturederror', (e) => {
    console.error('[engine] uncaptured GPU error:', e.error?.message ?? e.error);
  });
  device.lost.then((info) => {
    if (info.reason === 'destroyed') return;
    console.warn('[engine] device lost:', info.message);
    onLost?.(info);
  });
  return {
    adapter, device,
    features: new Set(features),
    limits: device.limits,
    info: { vendor: info.vendor, architecture: info.architecture, description: info.description },
    debug,
  };
}

export function configureCanvas(device, canvas, { alphaMode = 'opaque' } = {}) {
  const ctx = canvas.getContext('webgpu');
  if (!ctx) throw new EngineError('canvas.getContext("webgpu") failed');
  const format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format, alphaMode, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  return { ctx, format };
}

// wrap a frame in validation / out-of-memory scopes when debugging; otherwise free
export async function withErrorScopes(device, debug, fn) {
  if (!debug) return fn();
  device.pushErrorScope('out-of-memory');
  device.pushErrorScope('validation');
  try { return fn(); }
  finally {
    const v = await device.popErrorScope();
    const m = await device.popErrorScope();
    if (v) console.error('[engine] validation:', v.message);
    if (m) console.error('[engine] out of memory:', m.message);
  }
}
