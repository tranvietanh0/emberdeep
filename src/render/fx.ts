import * as THREE from 'three';

const MAX = 3200;
const DECALS = 56;
const BEAMS = 90;

interface Decal { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; t: number; dur: number; follow?: THREE.Vector3; busy: boolean }
interface Beam { mesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>; t: number; dur: number }
export interface BurstOptions { count?: number; speed?: number; size?: number; life?: number; gravity?: number; up?: number; spread?: number; drag?: number }

export const enum DecalKind { Disc, Lane, Wave, Slash }

const DECAL_FRAG = `
  uniform vec3 color; uniform float t, kind, arc; varying vec2 v;
  void main(){
    vec2 p = v * 2.0 - 1.0; float r = length(p); float a = 0.0;
    if (kind < 0.5) {
      if (r > 1.0) discard;
      a = 0.16 + 0.34 * step(r, t) + smoothstep(0.9, 0.97, r) * 0.9 + smoothstep(t - 0.1, t, r) * step(r, t) * 0.5;
    } else if (kind < 1.5) {
      float edge = max(abs(p.x), abs(p.y));
      a = 0.16 + 0.34 * step(v.y, t) + smoothstep(0.86, 0.95, abs(p.x)) * 0.8 + smoothstep(0.97, 0.99, edge) * 0.4;
    } else if (kind < 2.5) {
      float w = 1.0 - pow(1.0 - t, 3.0);
      a = smoothstep(w - 0.28, w, r) * step(r, w) * (1.0 - t) * 1.6;
    } else {
      float ang = atan(p.x, p.y);
      float sweep = mix(-arc, arc, min(1.0, t * 1.9)) * 0.5;
      float trail = smoothstep(sweep - arc * 0.75, sweep, ang) * step(ang, sweep) * step(-arc * 0.5, ang);
      a = trail * trail * smoothstep(0.5 + 0.3 * (1.0 - trail), 0.9, r) * smoothstep(1.0, 0.95, r) * (1.0 - smoothstep(0.45, 1.0, t)) * 0.95;
    }
    if (a < 0.01) discard;
    gl_FragColor = vec4(color * (kind > 2.5 ? 1.1 : kind > 1.5 ? 1.8 : 1.0), a);
  }`;

/** Pooled visual effects: additive particles, ground decals and light beams. */
export class Fx {
  private readonly pos = new Float32Array(MAX * 3);
  private readonly vel = new Float32Array(MAX * 3);
  private readonly col = new Float32Array(MAX * 4);
  private readonly size = new Float32Array(MAX);
  private readonly baseSize = new Float32Array(MAX);
  private readonly life = new Float32Array(MAX);
  private readonly maxLife = new Float32Array(MAX);
  private readonly gravity = new Float32Array(MAX);
  private readonly drag = new Float32Array(MAX);
  private readonly geo = new THREE.BufferGeometry();
  private readonly points: THREE.Points;
  private readonly decals: Decal[] = [];
  private readonly beams: Beam[] = [];
  private readonly lights: { light: THREE.PointLight; t: number; dur: number; power: number }[] = [];
  private cursor = 0;
  private readonly c = new THREE.Color();

  constructor(private readonly scene: THREE.Scene) {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('tint', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 tint; attribute float size; varying vec4 c;
        void main(){ c = tint; vec4 m = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * m; gl_PointSize = size * projectionMatrix[1][1] * 420.0 / -m.z; }`,
      fragmentShader: `varying vec4 c; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0 || c.a < 0.004) discard; float g = pow(1.0 - d, 1.6); gl_FragColor = vec4(c.rgb * (0.7 + g * 1.3), c.a * g); }`,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);

    const plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    for (let i = 0; i < DECALS; i++) {
      const mesh = new THREE.Mesh(plane, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { color: { value: new THREE.Color() }, t: { value: 0 }, kind: { value: 0 }, arc: { value: 2 } },
        vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: DECAL_FRAG,
      }));
      mesh.visible = false;
      mesh.renderOrder = 3;
      scene.add(mesh);
      this.decals.push({ mesh, t: 0, dur: 1, busy: false });
    }
    const box = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < BEAMS; i++) {
      const mesh = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      mesh.visible = false;
      scene.add(mesh);
      this.beams.push({ mesh, t: 0, dur: 1 });
    }
    // A fixed number of lights: adding lights at runtime would recompile every shader.
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 16, 1.6);
      scene.add(light);
      this.lights.push({ light, t: 1, dur: 1, power: 0 });
    }
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: number, size: number, life: number, gravity = 0, drag = 1) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.c.set(color);
    this.col.set([this.c.r, this.c.g, this.c.b, 1], i * 4);
    this.baseSize[i] = size;
    this.life[i] = this.maxLife[i] = life;
    this.gravity[i] = gravity;
    this.drag[i] = drag;
  }

  burst(x: number, y: number, z: number, color: number, o: BurstOptions = {}) {
    const { count = 14, speed = 6, size = 0.5, life = 0.5, gravity = -9, up = 2, spread = 0.2, drag = 2.5 } = o;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.random(), s = speed * (0.35 + Math.random() * 0.65);
      this.spawn(x + (Math.random() - 0.5) * spread, y + (Math.random() - 0.5) * spread, z + (Math.random() - 0.5) * spread,
        Math.cos(a) * s * Math.sqrt(1 - e * e), e * s * 0.6 + up, Math.sin(a) * s * Math.sqrt(1 - e * e),
        color, size * (0.5 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.7), gravity, drag);
    }
  }

  flash(x: number, y: number, z: number, color: number, power = 90, dur = 0.3) {
    const slot = this.lights.reduce((a, b) => (a.t / a.dur > b.t / b.dur ? a : b));
    slot.light.color.set(color);
    slot.light.position.set(x, y, z);
    slot.t = 0; slot.dur = dur; slot.power = power;
  }

  private decal(kind: DecalKind, x: number, z: number, sx: number, sz: number, rot: number, color: number, dur: number, y: number, arc = 2): Decal {
    const d = this.decals.find((q) => !q.busy) ?? this.decals.reduce((a, b) => (a.t / a.dur > b.t / b.dur ? a : b));
    const u = d.mesh.material.uniforms;
    u.color.value.set(color); u.t.value = 0; u.kind.value = kind; u.arc.value = arc;
    d.mesh.position.set(x, y, z);
    d.mesh.scale.set(sx, 1, sz);
    d.mesh.rotation.y = rot;
    d.mesh.visible = true;
    d.t = 0; d.dur = dur; d.busy = true; d.follow = undefined;
    return d;
  }

  /** Filling warning disc. Everything dangerous in the game announces itself with one of these. */
  warnDisc(x: number, z: number, r: number, dur: number, color: number, follow?: THREE.Vector3) {
    this.decal(DecalKind.Disc, x, z, r, r, 0, color, dur, 0.1).follow = follow;
  }
  /** Filling warning lane that starts at (x, z) and runs `length` units along `angle`. */
  warnLane(x: number, z: number, angle: number, length: number, width: number, dur: number, color: number) {
    const h = length / 2;
    this.decal(DecalKind.Lane, x + Math.sin(angle) * h, z + Math.cos(angle) * h, width / 2, h, angle + Math.PI, color, dur, 0.1);
  }
  wave(x: number, z: number, r: number, color: number, dur = 0.5) { this.decal(DecalKind.Wave, x, z, r, r, 0, color, dur, 0.14); }
  slash(x: number, z: number, r: number, angle: number, arc: number, color: number, dur = 0.26, flip = false) {
    const d = this.decal(DecalKind.Slash, x, z, flip ? -r : r, r, angle + Math.PI, color, dur, 1.15, arc);
    d.mesh.material.side = THREE.DoubleSide;
  }

  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, color: number, width = 0.12, dur = 0.2) {
    const b = this.beams.reduce((p, q) => (p.t / p.dur > q.t / q.dur || !p.mesh.visible ? p : q));
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    b.mesh.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    b.mesh.scale.set(width, width, len);
    b.mesh.lookAt(bx, by, bz);
    b.mesh.material.color.set(color).multiplyScalar(2.4);
    b.mesh.visible = true;
    b.t = 0; b.dur = dur;
  }
  lightning(ax: number, ay: number, az: number, bx: number, by: number, bz: number, color: number) {
    const n = 5;
    let px = ax, py = ay, pz = az;
    for (let i = 1; i <= n; i++) {
      const k = i / n, j = i === n ? 0 : 0.7;
      const x = ax + (bx - ax) * k + (Math.random() - 0.5) * j, y = ay + (by - ay) * k + (Math.random() - 0.5) * j, z = az + (bz - az) * k + (Math.random() - 0.5) * j;
      this.beam(px, py, pz, x, y, z, color, 0.11, 0.22);
      px = x; py = y; pz = z;
    }
  }

  clear() {
    this.life.fill(0);
    for (const d of this.decals) { d.busy = false; d.mesh.visible = false; }
    for (const b of this.beams) b.mesh.visible = false;
  }

  update(dt: number) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) { this.size[i] = 0; this.col[i * 4 + 3] = 0; continue; }
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.maxLife[i]), j = i * 3, f = Math.exp(-this.drag[i] * dt);
      this.vel[j] *= f; this.vel[j + 2] *= f;
      this.vel[j + 1] = this.vel[j + 1] * f + this.gravity[i] * dt;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      if (this.pos[j + 1] < 0.08 && this.gravity[i] < 0) { this.pos[j + 1] = 0.08; this.vel[j + 1] *= -0.35; }
      this.size[i] = this.baseSize[i] * (0.35 + 0.65 * k);
      this.col[i * 4 + 3] = Math.min(1, k * 2.2);
    }
    for (const a of ['position', 'tint', 'size']) this.geo.attributes[a].needsUpdate = true;
    for (const d of this.decals) {
      if (!d.busy) continue;
      d.t += dt;
      d.mesh.material.uniforms.t.value = Math.min(1, d.t / d.dur);
      if (d.follow) { d.mesh.position.x = d.follow.x; d.mesh.position.z = d.follow.z; }
      if (d.t >= d.dur) { d.busy = false; d.mesh.visible = false; }
    }
    for (const b of this.beams) {
      if (!b.mesh.visible) continue;
      b.t += dt;
      b.mesh.material.opacity = Math.max(0, 1 - b.t / b.dur);
      if (b.t >= b.dur) b.mesh.visible = false;
    }
    for (const l of this.lights) { l.t += dt; l.light.intensity = Math.max(0, 1 - l.t / l.dur) * l.power; }
  }

  dispose() { this.scene.remove(this.points); }
}
