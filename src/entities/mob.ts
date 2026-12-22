import * as THREE from 'three';
import type { Element } from '../data/elements';
import { angleDelta, damp } from '../core/rng';
import type { Rig } from './rig';
import type { World } from '../systems/world';

/** Shared state of everything the hero can hit. */
export abstract class Mob {
  readonly pos = new THREE.Vector3();
  facing = 0;
  hp: number;
  dead = false;
  awake = false;
  stun = 0;
  slow = 0;
  burn = 0;
  burnDps = 0;
  burnElement: Element = 'fire';
  frozen = false;
  corpse = 0;
  readonly knock = new THREE.Vector3();
  abstract readonly isBoss: boolean;
  abstract readonly name: string;
  readonly elite?: string;

  constructor(readonly rig: Rig, readonly maxHp: number, readonly radius: number, readonly height: number, readonly xp: number, x: number, z: number) {
    this.hp = maxHp;
    this.pos.set(x, 0, z);
    this.rig.root.position.copy(this.pos);
    this.facing = Math.random() * 6.28;
    this.rig.root.rotation.y = this.facing;
  }

  abstract think(dt: number, w: World): void;
  abstract onDeath(w: World): void;
  /** Lets elites and bosses change incoming damage. */
  absorb(damage: number): number { return damage; }

  turnTo(x: number, z: number, dt: number, rate = 9) {
    this.facing += angleDelta(this.facing, Math.atan2(x - this.pos.x, z - this.pos.z)) * damp(rate, dt);
  }
  distanceTo(x: number, z: number) { return Math.hypot(x - this.pos.x, z - this.pos.z); }

  update(dt: number, w: World) {
    if (this.dead) {
      this.corpse += dt;
      if (this.corpse > 2.2) this.rig.root.position.y = -(this.corpse - 2.2) * 0.9;
      this.rig.update(dt);
      return;
    }
    if (this.burn > 0) { this.burn -= dt; w.tickDamage(this, this.burnDps * dt, this.burnElement); if (this.dead) return; }
    this.slow = Math.max(0, this.slow - dt);
    if (this.knock.lengthSq() > 0.01) {
      w.nav.move(this.pos, this.knock.x * dt, this.knock.z * dt, this.radius, true);
      this.knock.multiplyScalar(Math.exp(-9 * dt));
    }
    const speed = this.slow > 0 ? 0.5 : 1;
    if (this.stun > 0) { this.stun -= dt; if (this.stun <= 0) this.frozen = false; } else this.think(dt * speed, w);
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.facing;
    this.rig.update(this.frozen ? 0 : dt * speed);
  }
}
