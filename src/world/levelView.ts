import * as THREE from 'three';
import type { Assets } from '../core/assets';
import { Rng } from '../core/rng';
import type { FloorDef } from '../data/floors';
import { CELL, FLOOR, LAVA, VOID, type Dungeon } from './dungeon';
import type { Fx } from '../render/fx';

const CHUNK = 9 * CELL;
const TORCH_LIGHTS = 7;

interface Placement { x: number; y: number; z: number; rot: number; sx?: number; sy?: number; shade?: number; id?: number }
export interface ChestView { group: THREE.Group; lid: THREE.Object3D; open: number; opened: boolean }

const LAVA_FRAG = `
  uniform float time; uniform vec3 hot; varying vec3 w;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
  void main(){
    vec2 p = w.xz * 0.75;
    float a = n(p + vec2(time * 0.18, time * 0.1)) * 0.6 + n(p * 2.3 - vec2(time * 0.22, 0.0)) * 0.4;
    float crack = smoothstep(0.42, 0.62, a);
    vec3 c = mix(vec3(0.16, 0.02, 0.01), hot, crack) + vec3(1.0, 0.7, 0.2) * smoothstep(0.62, 0.8, a) * 1.6;
    gl_FragColor = vec4(c, 1.0);
  }`;
const PORTAL_FRAG = `
  uniform float time, power; uniform vec3 color; varying vec2 v;
  void main(){
    vec2 p = v * 2.0 - 1.0; float r = length(p); if (r > 1.0) discard;
    float a = atan(p.y, p.x);
    float s = sin(a * 5.0 + r * 11.0 - time * 5.0) * 0.5 + 0.5;
    float ring = smoothstep(0.72, 0.9, r) * smoothstep(1.0, 0.94, r);
    vec3 c = color * (s * (1.0 - r) * 1.7 + ring * 2.6 + smoothstep(0.35, 0.0, r) * 2.0);
    gl_FragColor = vec4(c, (0.35 + 0.65 * power) * smoothstep(1.0, 0.9, r));
  }`;

/** Turns generated floor data into meshes. Everything static is instanced per map chunk so it can be culled. */
export class LevelView {
  readonly root = new THREE.Group();
  readonly chests: ChestView[] = [];
  readonly shrineOrbs: THREE.Mesh[] = [];
  private readonly spikes: THREE.Object3D[] = [];
  private readonly breakables = new Map<number, { mesh: THREE.InstancedMesh; index: number }>();
  private readonly lights: THREE.PointLight[] = [];
  private readonly lava: THREE.ShaderMaterial;
  private readonly portalMat: THREE.ShaderMaterial;
  private readonly portal: THREE.Mesh;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly owned: { dispose(): void }[] = [];
  private time = 0;
  private emberTimer = 0;
  portalOpen = false;

  constructor(private readonly assets: Assets, private readonly d: Dungeon, private readonly floor: FloorDef, seed: number, private readonly isLast: boolean) {
    const rng = new Rng(seed + 99);
    this.material = assets.propMaterial.clone();
    this.material.color.set(floor.tint);
    this.lava = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, hot: { value: new THREE.Color(0xff4a08) } },
      vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: LAVA_FRAG,
    });
    this.portalMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { time: { value: 0 }, power: { value: 0 }, color: { value: new THREE.Color(floor.accent) } },
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: PORTAL_FRAG,
    });
    this.owned.push(this.material, this.lava, this.portalMat);

    this.buildShell(rng);
    this.place(d.props.map((p, i) => ({ kind: p.kind, x: p.x, y: 0, z: p.z, rot: p.rot, id: p.breakable ? i : undefined })));
    d.chests.forEach((c) => this.addChest(c.x, c.z, c.rot, c.gold));
    d.shrines.forEach((s) => this.addShrine(s.x, s.z));
    d.spikes.forEach((s) => this.addSpikes(s.x, s.z));

    this.portal = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4).rotateX(-Math.PI / 2), this.portalMat);
    this.portal.position.set(d.exit.x, 0.12, d.exit.z);
    this.portal.visible = false;
    this.root.add(this.portal);
    this.owned.push(this.portal.geometry);

    for (let i = 0; i < TORCH_LIGHTS; i++) {
      const l = new THREE.PointLight(floor.torch, 0, 15, 1.7);
      this.lights.push(l);
      this.root.add(l);
    }
  }

  private buildShell(rng: Rng) {
    const { d, floor } = this;
    const get = (x: number, z: number) => (x < 0 || z < 0 || x >= d.size || z >= d.size ? VOID : d.cells[z * d.size + x]);
    const out: (Placement & { kind: string })[] = [];
    const lava: Placement[] = [], skirt: Placement[] = [];
    const tall = new Map<string, number>(), short = new Set<string>();
    const corner = (m: 'tall' | 'short', x: number, z: number, axis: number) => {
      const k = `${x},${z}`;
      if (m === 'tall') tall.set(k, (tall.get(k) ?? 0) | axis); else short.add(k);
    };
    for (let z = 0; z < d.size; z++) for (let x = 0; x < d.size; x++) {
      const cell = get(x, z);
      if (cell === VOID) continue;
      const wx = x * CELL, wz = z * CELL, h = CELL / 2;
      if (cell === LAVA) lava.push({ x: wx, y: -0.45, z: wz, rot: 0 });
      else if (!d.spikes.some((s) => s.x === wx && s.z === wz)) this.floorTile(rng, out, wx, wz, d.roomAt[z * d.size + x] < 0);
      for (const [dx, dz, rot] of [[0, 1, 0], [1, 0, Math.PI / 2], [0, -1, Math.PI], [-1, 0, -Math.PI / 2]] as const) {
        const next = get(x + dx, z + dz);
        if (cell === FLOOR && next !== FLOOR) skirt.push({ x: wx + dx * h, y: -0.08, z: wz + dz * h, rot });
        if (next !== VOID) continue;
        const ex = wx + dx * h, ez = wz + dz * h;
        const far = dz < 0 || dx < 0;
        const wallRot = dz !== 0 ? 0 : Math.PI / 2;
        if (far) {
          const kind = rng.weighted([['wall', 12], ['wall_cracked', 2.5], ['wall_arched', 2], ['wall_archedwindow_gated', 1.6], ['wall_pillar', 1.4], ['wall_shelves', 0.9]] as const);
          out.push({ kind, x: ex, y: 0, z: ez, rot: wallRot, shade: rng.range(0.9, 1) });
          const torch = d.torches.some((t) => Math.abs(t.x - ex) < 1 && Math.abs(t.z - ez) < 1);
          if (!torch && kind === 'wall' && rng.chance(0.3)) {
            const b = floor.banner === 'white' ? 'banner_patternC_white' : `banner_patternA_${floor.banner}`;
            out.push({ kind: rng.chance(0.4) ? `banner_triple_${floor.banner}` : b, x: ex, y: 0, z: ez, rot: wallRot });
          }
        } else out.push({ kind: 'barrier', x: ex, y: 0, z: ez, rot: wallRot });
        const px = -dz * h, pz = dx * h, axis = dz !== 0 ? 1 : 2;
        corner(far ? 'tall' : 'short', ex + px, ez + pz, axis);
        corner(far ? 'tall' : 'short', ex - px, ez - pz, axis);
      }
    }
    // Corner posts hide the seams where two wall pieces meet.
    const at = (k: string) => k.split(',').map(Number);
    for (const [k, axes] of tall) if (axes === 3 || short.has(k)) { const [x, z] = at(k); out.push({ kind: 'pillar', x, y: 0, z, rot: 0, sy: 1.04 }); }
    for (const k of short) if (!tall.has(k)) { const [x, z] = at(k); out.push({ kind: 'column', x, y: 0, z, rot: 0, sy: 1.12 }); }
    d.torches.forEach((t) => out.push({ kind: 'torch_mounted', x: t.x, y: 2.1, z: t.z, rot: t.rot }));
    this.place(out);

    const quad = new THREE.PlaneGeometry(CELL, CELL).rotateX(-Math.PI / 2);
    this.instance(quad, this.lava, lava, false);
    const drop = new THREE.PlaneGeometry(CELL, 5).translate(0, -2.5, 0);
    const top = new THREE.Color(floor.ground).multiplyScalar(0.9), bottom = new THREE.Color(floor.fog);
    drop.setAttribute('color', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap((i) => (i < 2 ? top : bottom).toArray()), 3));
    const cliff = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.instance(drop, cliff, skirt, false);
    this.owned.push(quad, drop, cliff);
  }

  private floorTile(rng: Rng, out: (Placement & { kind: string })[], x: number, z: number, corridor: boolean) {
    const shade = rng.range(0.82, 1), rot = rng.int(0, 3) * Math.PI / 2;
    if (rng.chance(this.floor.dirt)) { out.push({ kind: rng.chance(0.3) ? 'floor_dirt_large_rocky' : 'floor_dirt_large', x, y: 0, z, rot, shade }); return; }
    if (corridor && rng.chance(0.4)) { out.push({ kind: 'floor_wood_large_dark', x, y: 0, z, rot: 0, shade }); return; }
    if (rng.chance(0.28)) {
      for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const kind = rng.weighted([['floor_tile_small', 6], ['floor_tile_small_broken_A', 1.4], ['floor_tile_small_broken_B', 1.4], ['floor_tile_small_decorated', 1.6], ['floor_tile_small_weeds_A', 1]] as const);
        out.push({ kind, x: x + ox, y: 0, z: z + oz, rot: rng.int(0, 3) * Math.PI / 2, shade: shade * rng.range(0.92, 1) });
      }
      return;
    }
    out.push({ kind: rng.weighted([['floor_tile_large', 10], ['floor_tile_large_rocks', 1], ['floor_tile_big_grate', 0.3]] as const), x, y: 0, z, rot, shade });
  }

  private place(list: (Placement & { kind: string })[]) {
    const groups = new Map<string, (Placement & { kind: string })[]>();
    for (const p of list) {
      const k = `${p.kind}|${Math.floor(p.x / CHUNK)}|${Math.floor(p.z / CHUNK)}`;
      const g = groups.get(k);
      if (g) g.push(p); else groups.set(k, [p]);
    }
    for (const group of groups.values()) {
      const parts = this.assets.props.get(group[0].kind);
      if (!parts) throw new Error(`Prop "${group[0].kind}" is missing from dungeon.glb`);
      for (const part of parts) {
        const mesh = this.instance(part.geometry, this.material, group, !group[0].kind.startsWith('floor'));
        group.forEach((p, index) => { if (p.id !== undefined) this.breakables.set(p.id, { mesh, index }); });
      }
    }
  }

  private instance(geo: THREE.BufferGeometry, mat: THREE.Material, list: Placement[], cast: boolean): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    const o = new THREE.Object3D(), c = new THREE.Color();
    list.forEach((p, i) => {
      o.position.set(p.x, p.y, p.z);
      o.rotation.y = p.rot;
      o.scale.set(p.sx ?? 1, p.sy ?? 1, p.sx ?? 1);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      if (mat === this.material) mesh.setColorAt(i, c.setScalar(p.shade ?? 1));
    });
    mesh.castShadow = cast;
    mesh.receiveShadow = mat === this.material;
    this.root.add(mesh);
    this.owned.push(mesh);
    return mesh;
  }

  private part(kind: string, filter?: (n: string) => boolean): THREE.Group {
    const g = new THREE.Group();
    for (const p of this.assets.props.get(kind) ?? []) if (!filter || filter(p.name)) {
      const m = new THREE.Mesh(p.geometry, this.material);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    return g;
  }

  private addChest(x: number, z: number, rot: number, gold: boolean) {
    const kind = gold ? 'chest_gold' : 'chest';
    const group = this.part(kind, (n) => !n.includes('lid'));
    const lid = this.part(kind, (n) => n.includes('lid'));
    // The lid hinges on its back edge.
    const hinge = new THREE.Group();
    hinge.position.set(0, 0.6, -0.6);
    lid.position.set(0, -0.6, 0.6);
    hinge.add(lid);
    group.add(hinge);
    group.position.set(x, 0, z);
    group.rotation.y = rot;
    if (gold) group.scale.setScalar(1.25);
    this.root.add(group);
    this.chests.push({ group, lid: hinge, open: 0, opened: false });
  }

  private addShrine(x: number, z: number) {
    const base = this.part('column');
    base.scale.set(1.9, 1, 1.9);
    base.position.set(x, 0, z);
    const mat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: this.floor.accent, emissiveIntensity: 3 });
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), mat);
    orb.position.set(x, 2.3, z);
    this.root.add(base, orb);
    this.owned.push(orb.geometry, mat);
    this.shrineOrbs.push(orb);
  }

  private addSpikes(x: number, z: number) {
    const plate = this.part('floor_tile_big_spikes', (n) => !/^spikes/.test(n));
    const teeth = this.part('floor_tile_big_spikes', (n) => /^spikes/.test(n));
    plate.position.set(x, 0, z);
    teeth.position.set(x, -2, z);
    this.root.add(plate, teeth);
    this.spikes.push(teeth);
  }

  /** `raise` is 0 (hidden) to 1 (fully out). */
  setSpikes(i: number, raise: number) { this.spikes[i].position.y = -2 + raise * 1.75; }

  breakProp(id: number) {
    const b = this.breakables.get(id);
    if (!b) return;
    b.mesh.setMatrixAt(b.index, new THREE.Matrix4().makeScale(0, 0, 0));
    b.mesh.instanceMatrix.needsUpdate = true;
  }

  openPortal() { this.portalOpen = true; this.portal.visible = !this.isLast; }

  update(dt: number, x: number, z: number, fx: Fx) {
    this.time += dt;
    this.lava.uniforms.time.value = this.time;
    this.portalMat.uniforms.time.value = this.time;
    this.portalMat.uniforms.power.value += ((this.portalOpen ? 1 : 0) - this.portalMat.uniforms.power.value) * dt * 2;
    for (const c of this.chests) if (c.opened && c.open < 1) { c.open = Math.min(1, c.open + dt * 2.4); c.lid.rotation.x = -1.9 * (1 - Math.pow(1 - c.open, 3)); }
    this.shrineOrbs.forEach((o, i) => { o.rotation.y += dt; o.position.y = 2.3 + Math.sin(this.time * 2 + i) * 0.14; });

    const near = this.d.torches.map((t) => ({ t, d: (t.x - x) ** 2 + (t.z - z) ** 2 })).filter((e) => e.d < 1000).sort((a, b) => a.d - b.d);
    this.lights.forEach((l, i) => {
      const e = near[i];
      if (!e) { l.intensity = 0; return; }
      l.position.set(e.t.x + Math.sin(e.t.rot) * 1, 3.1, e.t.z + Math.cos(e.t.rot) * 1);
      const flicker = 0.86 + 0.14 * Math.sin(this.time * 11 + e.t.x * 3 + e.t.z) * Math.sin(this.time * 7.3 + e.t.z);
      l.intensity = 34 * flicker * Math.min(1, Math.max(0, (1000 - e.d) / 500));
    });

    this.emberTimer -= dt;
    if (this.emberTimer > 0) return;
    this.emberTimer = 0.045;
    for (const e of near) {
      if (Math.random() > 0.75) continue;
      const fxX = e.t.x + Math.sin(e.t.rot) * 0.38, fxZ = e.t.z + Math.cos(e.t.rot) * 0.38;
      fx.spawn(fxX + (Math.random() - 0.5) * 0.16, 2.72, fxZ + (Math.random() - 0.5) * 0.16, 0, 1.1 + Math.random() * 0.9, 0, this.floor.torch, 0.62, 0.5, 0, 0);
    }
    // Drifting ash around the hero, so the air never looks empty.
    fx.spawn(x + (Math.random() - 0.5) * 30, Math.random() * 5, z + (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 0.6, 0.3 + Math.random() * 0.5, (Math.random() - 0.5) * 0.6, this.floor.accent, 0.13, 3.2, 0, 0);
    if (this.portalOpen && !this.isLast) {
      const a = Math.random() * 6.28;
      fx.spawn(this.d.exit.x + Math.cos(a) * 1.9, 0.2, this.d.exit.z + Math.sin(a) * 1.9, 0, 2 + Math.random() * 2, 0, this.floor.accent, 0.4, 0.9, 0, 0);
    }
  }

  dispose() {
    this.root.removeFromParent();
    this.owned.forEach((o) => o.dispose());
  }
}
