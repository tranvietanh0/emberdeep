import * as THREE from 'three';
import { RARITIES, RARITY, type Item } from '../data/items';
import { BAG_SIZE, MAX_POTIONS } from './run';
import type { World } from './world';

type DropKind = 'gold' | 'potion' | 'item' | 'ember';
interface Drop { kind: DropKind; mesh: THREE.Object3D; vx: number; vy: number; vz: number; age: number; amount: number; item?: Item; told: boolean }

/** Loot on the floor. Everything is picked up by walking near it. */
export class Drops {
  readonly live: Drop[] = [];
  private readonly gem = new THREE.OctahedronGeometry(0.34);
  private readonly orb = new THREE.SphereGeometry(0.28, 14, 10);
  private readonly pillar = new THREE.CylinderGeometry(0.1, 0.22, 7, 8, 1, true).translate(0, 3.5, 0);
  private readonly materials = new Map<string, THREE.Material>();

  constructor(private readonly root: THREE.Object3D, private readonly coin: THREE.BufferGeometry, private readonly coinMat: THREE.Material) {}

  private glow(hex: number, opacity = 1): THREE.Material {
    const key = `${hex}|${opacity}`;
    let m = this.materials.get(key);
    if (!m) {
      m = opacity < 1
        ? new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
        : new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.6, roughness: 0.3 });
      this.materials.set(key, m);
    }
    return m;
  }

  private add(kind: DropKind, mesh: THREE.Object3D, x: number, z: number, amount: number, item?: Item) {
    const a = Math.random() * 6.283, s = kind === 'ember' ? 0 : 2 + Math.random() * 3;
    mesh.position.set(x, 1, z);
    this.root.add(mesh);
    this.live.push({ kind, mesh, vx: Math.cos(a) * s, vy: 6 + Math.random() * 2, vz: Math.sin(a) * s, age: 0, amount, item, told: false });
  }

  gold(x: number, z: number, amount: number) {
    const n = Math.min(6, Math.max(1, Math.round(amount / 8)));
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.coin, this.coinMat);
      m.scale.setScalar(1.35);
      m.castShadow = true;
      this.add('gold', m, x, z, Math.max(1, Math.round(amount / n)));
    }
  }
  potion(x: number, z: number) { this.add('potion', new THREE.Mesh(this.orb, this.glow(0xff2f4a)), x, z, 1); }
  ember(x: number, z: number) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(this.gem, this.glow(0xff7a1a));
    core.scale.setScalar(2.4);
    g.add(core, new THREE.Mesh(this.pillar, this.glow(0xff8a2a, 0.5)));
    this.add('ember', g, x, z, 1);
  }
  item(x: number, z: number, item: Item) {
    const g = new THREE.Group(), hex = RARITY[item.rarity].hex;
    g.add(new THREE.Mesh(this.gem, this.glow(hex)));
    if (RARITIES.indexOf(item.rarity) >= 2) g.add(new THREE.Mesh(this.pillar, this.glow(hex, 0.38)));
    this.add('item', g, x, z, 1, item);
  }

  update(dt: number, w: World) {
    const p = w.player;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const d = this.live[i], m = d.mesh.position;
      d.age += dt;
      d.mesh.rotation.y += dt * 2.4;
      const floor = d.kind === 'gold' ? 0.3 : d.kind === 'ember' ? 1.5 : 0.65;
      if (d.vy !== 0) {
        const at = { x: m.x, z: m.z };
        w.nav.move(at, d.vx * dt, d.vz * dt, 0.3, true);
        m.x = at.x; m.z = at.z;
        d.vy -= 22 * dt;
        m.y += d.vy * dt;
        if (m.y <= floor) { m.y = floor; d.vy = 0; if (d.item && RARITIES.indexOf(d.item.rarity) >= 3) w.audio.play('rare'); }
        continue;
      }
      if (p.dead || d.age < 0.45) continue;
      const dx = p.pos.x - m.x, dz = p.pos.z - m.z, dist = Math.hypot(dx, dz);
      const full = d.kind === 'item' ? w.run.bag.length >= BAG_SIZE : d.kind === 'potion' && w.run.potions >= MAX_POTIONS;
      if (full) { if (d.kind === 'item' && dist < 1.8 && !d.told) { d.told = true; w.events.toast('Bag is full', 'bad'); } if (dist > 3) d.told = false; continue; }
      const reach = d.kind === 'ember' ? 0 : d.kind === 'gold' ? 5.5 : 3.4;
      if (dist < reach && dist > 0.01) { const s = 13 * dt * (1.4 - dist / reach); m.x += (dx / dist) * s; m.z += (dz / dist) * s; }
      if (dist > (d.kind === 'ember' ? 1.8 : 1.1)) continue;
      d.mesh.removeFromParent();
      this.live.splice(i, 1);
      w.collect(d.kind, d.amount, d.item);
    }
  }

  dispose() {
    this.live.forEach((d) => d.mesh.removeFromParent());
    [this.gem, this.orb, this.pillar].forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
