// Cameras and controls. Right-handed, Y up, looking down -Z. Reversed-Z infinite projection by default.

import { mat4, vec3, quat, DEG, clamp } from './math.js';

export class Camera {
  constructor({ fov = 50, near = 0.05, far = null, ortho = null } = {}) {
    this.fov = fov; this.near = near; this.far = far; this.ortho = ortho;   // ortho: half-height in world units
    this.position = vec3.create(0, 0, 5); this.target = vec3.create(0, 0, 0); this.up = vec3.create(0, 1, 0);
    this.view = mat4.create(); this.proj = mat4.create(); this.viewProj = mat4.create(); this.invViewProj = mat4.create(); this.invView = mat4.create();
    this.aspect = 1;
  }
  lookAt(eye, target, up) { vec3.copy(this.position, eye); vec3.copy(this.target, target); if (up) vec3.copy(this.up, up); return this; }
  update(aspect = this.aspect) {
    this.aspect = aspect;
    mat4.lookAt(this.view, this.position, this.target, this.up);
    if (this.ortho != null) { const h = this.ortho, w = h * aspect; mat4.ortho(this.proj, -w, w, -h, h, this.near, this.far ?? 1000); }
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

// a camera path for captures: keyframes {t (0..1), position, target, fov} with smooth interpolation
export class CameraPath {
  constructor(keys) { this.keys = keys.slice().sort((a, b) => a.t - b.t); }
  at(t, cam) {
    const k = this.keys; t = clamp(t, 0, 1);
    let i = 0; while (i < k.length - 2 && t > k[i + 1].t) i++;
    const a = k[i], b = k[Math.min(i + 1, k.length - 1)];
    const u = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t), s = u * u * (3 - 2 * u);
    vec3.lerp(cam.position, a.position, b.position, s);
    vec3.lerp(cam.target, a.target ?? [0, 0, 0], b.target ?? [0, 0, 0], s);
    if (a.fov != null && b.fov != null) cam.fov = a.fov + (b.fov - a.fov) * s;
    return cam;
  }
}
