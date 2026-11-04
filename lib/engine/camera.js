// Cameras and controls. Right-handed, Y up, looking down -Z. Reversed-Z infinite projection by default.

import { mat4, vec3, quat, DEG, clamp } from './math.js';
import { easeFn } from './drivers.js';

export class Camera {
  constructor({ fov = 50, near = 0.05, far = null, ortho = null } = {}) {
    this.fov = fov; this.near = near; this.far = far; this.ortho = ortho;   // ortho: half-height in world units
    this.position = vec3.create(0, 0, 5); this.target = vec3.create(0, 0, 0); this.up = vec3.create(0, 1, 0);
    this.view = mat4.create(); this.proj = mat4.create(); this.viewProj = mat4.create(); this.invViewProj = mat4.create(); this.invView = mat4.create();
    this.aspect = 1;
  }
  lookAt(eye, target, up) { vec3.copy(this.position, eye); vec3.copy(this.target, target); if (up) vec3.copy(this.up, up); return this; }

  // ---- the easy moves a piece reaches for (all deterministic functions of their inputs) ----------------
  // a circle around the target: angle in turns (0..1, e.g. t.phase), radius, height above the target
  orbit({ turns = 0, radius = 4, height = 1, target = [0, 0, 0], tilt = 0 } = {}) {
    const a = turns * Math.PI * 2;
    return this.lookAt([target[0] + Math.sin(a) * radius, target[1] + height + Math.sin(a * 2) * tilt, target[2] + Math.cos(a) * radius], target);
  }
  // straight move between two eyes over t in 0..1 with an easing name ('linear' | 'smooth' | 'in' | 'out')
  dolly(from, to, t, { ease = 'smooth', target = this.target } = {}) {
    const u = Math.min(1, Math.max(0, t)), s = (EASE[ease] ?? easeFn(ease))(u);   // any easing: names, CSS, GSAP, drawn curves
    return this.lookAt([from[0] + (to[0] - from[0]) * s, from[1] + (to[1] - from[1]) * s, from[2] + (to[2] - from[2]) * s], target);
  }
  // named viewpoints at a distance
  preset(name, distance = 4, target = [0, 0, 0]) {
    const d = distance, [x, y, z] = target;
    const eye = { front: [x, y, z + d], back: [x, y, z - d], top: [x, y + d, z + 1e-3], side: [x + d, y, z], iso: [x + d * 0.7, y + d * 0.6, z + d * 0.7], low: [x, y + d * 0.15, z + d] }[name];
    if (!eye) throw new Error(`camera.preset: unknown "${name}" (front, back, top, side, iso, low)`);
    return this.lookAt(eye, target);
  }
  // a 2D stage in pixels: (0,0) top-left, (width,height) bottom-right at z = 0; particles and meshes use pixel units
  stage2d(width, height) {
    this.ortho = height / 2; this.near = -100; this.far = 100;
    return this.lookAt([width / 2, -height / 2, 10], [width / 2, -height / 2, 0], [0, 1, 0]);
  }
  // keyframes {t: 0..1, position, target?, fov?} evaluated at t with Catmull-Rom through positions
  keys(list, t) { (this._path ??= new CameraPath(list)).at(t, this); return this; }

  update(aspect = this.aspect) {
    this.aspect = aspect;
    mat4.lookAt(this.view, this.position, this.target, this.up);
    // orthographic is reversed-Z too (near → 1, far → 0), so one depth convention serves every camera
    if (this.ortho != null) { const h = this.ortho, w = h * aspect; mat4.ortho(this.proj, -w, w, -h, h, this.far ?? 1000, this.near); }
    else if (this.far) mat4.perspective(this.proj, this.fov * DEG, aspect, this.near, this.far);
    else mat4.perspectiveReversedInfinite(this.proj, this.fov * DEG, aspect, this.near);
    mat4.multiply(this.viewProj, this.proj, this.view);
    mat4.invert(this.invViewProj, this.viewProj);
    mat4.invert(this.invView, this.view);
    return this;
  }
  get forward() { return vec3.normalize(vec3.create(), vec3.sub(vec3.create(), this.target, this.position)); }
  // a world-space ray through a pixel (for picking, SDF raymarch setups done on the CPU)
  ray(px, py, width, height) {
    const nx = (px / width) * 2 - 1, ny = 1 - (py / height) * 2;
    const a = vec3.transformMat4(vec3.create(), [nx, ny, 1], this.invViewProj);   // reversed-Z: near is depth 1
    const b = vec3.transformMat4(vec3.create(), [nx, ny, 0.5], this.invViewProj);
    return { origin: a, dir: vec3.normalize(vec3.create(), vec3.sub(vec3.create(), b, a)) };
  }
}

// orbit around the target with the mouse / touch; wheel to dolly; shift-drag or right-drag to pan.
// Deterministic by default: it only changes when the user acts, and `set()` places it exactly.
export class OrbitControls {
  constructor(camera, element, { distance = 5, theta = 0, phi = 60 * DEG, minPhi = 0.01, maxPhi = Math.PI - 0.01, minDist = 0.1, maxDist = 1000, damping = 0.15 } = {}) {
    this.cam = camera; this.el = element; this.theta = theta; this.phi = phi; this.distance = distance;
    this.minPhi = minPhi; this.maxPhi = maxPhi; this.minDist = minDist; this.maxDist = maxDist; this.damping = damping;
    this.goal = { theta, phi, distance }; this.target = vec3.copy(vec3.create(), camera.target);
    this.changed = true; this.enabled = true;
    this.bind();
    this.apply(true);
  }
  set({ theta = this.goal.theta, phi = this.goal.phi, distance = this.goal.distance, target } = {}) {
    this.goal = { theta, phi: clamp(phi, this.minPhi, this.maxPhi), distance: clamp(distance, this.minDist, this.maxDist) };
    if (target) vec3.copy(this.target, target);
    this.apply(true); return this;
  }
  bind() {
    const el = this.el; let drag = null;
    el.addEventListener('pointerdown', (e) => { if (!this.enabled) return; drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
      if (drag.pan) {
        const s = this.goal.distance * 0.0015;
        const right = [this.cam.invView[0], this.cam.invView[1], this.cam.invView[2]], up = [this.cam.invView[4], this.cam.invView[5], this.cam.invView[6]];
        vec3.addScaled(this.target, this.target, right, -dx * s); vec3.addScaled(this.target, this.target, up, dy * s);
      } else { this.goal.theta -= dx * 0.006; this.goal.phi = clamp(this.goal.phi - dy * 0.006, this.minPhi, this.maxPhi); }
      this.changed = true;
    });
    const end = () => { drag = null; };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => { if (!this.enabled) return; e.preventDefault(); this.goal.distance = clamp(this.goal.distance * Math.exp(e.deltaY * 0.001), this.minDist, this.maxDist); this.changed = true; }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  apply(snap = false) {
    const k = snap ? 1 : this.damping;
    this.theta += (this.goal.theta - this.theta) * k; this.phi += (this.goal.phi - this.phi) * k; this.distance += (this.goal.distance - this.distance) * k;
    const sp = Math.sin(this.phi);
    vec3.set(this.cam.position, this.target[0] + this.distance * sp * Math.sin(this.theta), this.target[1] + this.distance * Math.cos(this.phi), this.target[2] + this.distance * sp * Math.cos(this.theta));
    vec3.copy(this.cam.target, this.target);
  }
  update() { if (this.changed || Math.abs(this.goal.theta - this.theta) + Math.abs(this.goal.phi - this.phi) + Math.abs(this.goal.distance - this.distance) > 1e-5) { this.apply(); this.changed = false; return true; } return false; }
}

const EASE = {
  linear: (u) => u, smooth: (u) => u * u * (3 - 2 * u), in: (u) => u * u, out: (u) => 1 - (1 - u) * (1 - u),
};

// a camera path for captures: keyframes {t (0..1), position, target, fov}; positions follow a Catmull-Rom
// spline through the keys (velocity continuous), targets and fov interpolate smoothly
export class CameraPath {
  constructor(keys) { this.keys = keys.slice().sort((a, b) => a.t - b.t); }
  at(t, cam) {
    const k = this.keys; t = clamp(t, 0, 1);
    if (k.length === 1) { vec3.copy(cam.position, k[0].position); if (k[0].target) vec3.copy(cam.target, k[0].target); return cam; }
    let i = 0; while (i < k.length - 2 && t > k[i + 1].t) i++;
    const a = k[i], b = k[Math.min(i + 1, k.length - 1)];
    const u = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t), s = u * u * (3 - 2 * u);
    const p0 = k[Math.max(i - 1, 0)].position, p1 = a.position, p2 = b.position, p3 = k[Math.min(i + 2, k.length - 1)].position;
    for (let c = 0; c < 3; c++) cam.position[c] = catmull(p0[c], p1[c], p2[c], p3[c], u);
    vec3.lerp(cam.target, a.target ?? [0, 0, 0], b.target ?? [0, 0, 0], s);
    if (a.fov != null && b.fov != null) cam.fov = a.fov + (b.fov - a.fov) * s;
    return cam;
  }
}
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
