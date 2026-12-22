import * as THREE from 'three';
import { ELEMENT_COLOR, type Element } from '../data/elements';
import { angleDelta } from '../core/rng';
import type { Mob } from './mob';
import type { World } from '../systems/world';

export interface ShotSpec {
  x: number; z: number; angle: number; speed: number; radius: number; life: number; element: Element;
  /** Flat damage for enemy shots; a damage multiplier for the hero's shots. */
  damage: number;
  friendly?: boolean;
  pierce?: number;
  splash?: number;
  homing?: number;
  source?: Mob;
}
interface Shot extends ShotSpec { mesh: THREE.Mesh; hit: Set<Mob>; trail: number }

export class Projectiles {
  readonly live: Shot[] = [];
  private readonly free: THREE.Mesh[] = [];
  private readonly ball = new THREE.IcosahedronGeometry(1, 1);
  private readonly materials = new Map<string, THREE.MeshBasicMaterial>();

  constructor(private readonly root: THREE.Object3D) {}

  spawn(s: ShotSpec) {
    const key = `${s.element}${s.friendly ? 1 : 0}`;
    let mat = this.materials.get(key);
    if (!mat) { mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(ELEMENT_COLOR[s.element]).multiplyScalar(2.6), fog: false }); this.materials.set(key, mat); }
    const mesh = this.free.pop() ?? new THREE.Mesh(this.ball, mat);
    mesh.material = mat;
    const bolt = s.element === 'phys';
    mesh.scale.set(bolt ? 0.1 : s.radius * 0.8, bolt ? 0.1 : s.radius * 0.8, bolt ? 0.75 : s.radius * 1.25);
    mesh.position.set(s.x + Math.sin(s.angle) * 0.9, 1.25, s.z + Math.cos(s.angle) * 0.9);
    mesh.rotation.y = s.angle;
    this.root.add(mesh);
    this.live.push({ ...s, mesh, hit: new Set(), trail: 0 });
  }

  update(dt: number, w: World) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const s = this.live[i], m = s.mesh.position;
      s.life -= dt;
      if (s.homing && !s.friendly && !w.player.dead) s.angle += Math.max(-1, Math.min(1, angleDelta(s.angle, Math.atan2(w.player.pos.x - m.x, w.player.pos.z - m.z)))) * s.homing * dt;
      m.x += Math.sin(s.angle) * s.speed * dt;
      m.z += Math.cos(s.angle) * s.speed * dt;
      s.mesh.rotation.y = s.angle;
      s.trail -= dt;
      if (s.trail <= 0) {
        s.trail = 0.022;
        w.fx.spawn(m.x, m.y, m.z, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.7, ELEMENT_COLOR[s.element], s.element === 'phys' ? 0.24 : s.radius * 1.5, 0.28, 0, 1);
      }
      const expired = s.life <= 0;
      let done = expired || w.nav.cellAt(m.x, m.z) === 0;
      if (!done && s.friendly) {
        for (const e of w.mobs) {
          if (e.dead || s.hit.has(e) || Math.hypot(e.pos.x - m.x, e.pos.z - m.z) > e.radius + s.radius + 0.2) continue;
          s.hit.add(e);
          if (s.splash) { done = true; break; }
          w.strike(e, s.damage, s.element, { fromX: m.x - Math.sin(s.angle), fromZ: m.z - Math.cos(s.angle), knock: 4 });
          if (s.hit.size > (s.pierce ?? 0)) { done = true; break; }
        }
        if (!done && w.breakAt(m.x, m.z, s.radius)) done = !s.pierce;
      } else if (!done && !w.player.dead && Math.hypot(w.player.pos.x - m.x, w.player.pos.z - m.z) < w.player.radius + s.radius) {
        done = w.hurtPlayer(s.damage, s.element, s.source);
      }
      if (!done) continue;
      if (s.friendly && s.splash) { w.explosion(m.x, m.z, s.splash, s.element, 0.06, true); w.strikeArea(m.x, m.z, s.splash, s.damage, s.element, { knock: 4 }); }
      w.fx.burst(m.x, m.y, m.z, ELEMENT_COLOR[s.element], { count: 9, speed: 5, size: 0.36, life: 0.3 });
      this.remove(i);
    }
  }

  private remove(i: number) {
    const [s] = this.live.splice(i, 1);
    s.mesh.removeFromParent();
    this.free.push(s.mesh);
  }
  /** Expires enemy shots. They leave on the next update: a boss can die to a shot while the list is being walked. */
  clearHostile() { for (const s of this.live) if (!s.friendly) s.life = 0; }
  dispose() { while (this.live.length) this.remove(0); this.ball.dispose(); this.materials.forEach((m) => m.dispose()); }
}
