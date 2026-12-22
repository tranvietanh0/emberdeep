import * as THREE from 'three';
import type { Assets } from '../core/assets';
import type { BossDef, BossPattern } from '../data/enemies';
import { ELEMENT_COLOR } from '../data/elements';
import type { World } from '../systems/world';
import type { Scaling } from './enemy';
import { Mob } from './mob';
import { Rig } from './rig';

/** Floor guardian. Runs one telegraphed pattern at a time and changes its list as its health drops. */
export class Boss extends Mob {
  readonly isBoss = true;
  readonly name: string;
  phase = 0;
  private busy = 0;
  private rest = 1.2;
  private step = 0;
  private invulnerable = 0;
  private dash: { x: number; z: number; t: number; dur: number; arc: number; hit: boolean; done: () => void } | null = null;
  private readonly from = new THREE.Vector3();
  private readonly damage: number;
  private readonly color: number;
  private readonly way = { x: 0, z: 0 };

  constructor(assets: Assets, readonly def: BossDef, x: number, z: number, scale: Scaling) {
    // Boss base stats are authored per floor, so only difficulty and new-game-plus scaling applies here.
    super(new Rig(assets, def.model, def.scale), Math.round(def.hp * scale.hp), 0.62 * def.scale, 2.3 * def.scale, def.xp, x, z);
    this.name = def.name;
    this.damage = def.damage * scale.damage;
    this.color = def.element === 'phys' ? 0xff3a20 : ELEMENT_COLOR[def.element];
    def.arms.forEach(([bone, prop]) => this.rig.attach(bone, prop));
    this.rig.tint(def.tint, 0.07);
    this.rig.play('Idle_Combat');
    this.facing = Math.PI / 4;
  }

  absorb(damage: number) { return this.invulnerable > 0 ? 0 : damage; }

  wake(w: World) {
    if (this.awake) return;
    this.awake = true;
    this.busy = 1.6;
    this.rig.play('Taunt_Longer', { loop: false, time: 1.6 });
    w.audio.play('roar');
    w.stage.shake(0.7);
    w.events.bossStart(this);
  }

  think(dt: number, w: World) {
    const p = w.player, d = this.distanceTo(p.pos.x, p.pos.z);
    this.invulnerable -= dt;
    if (!this.awake) { if (!p.dead && d < 13 && w.nav.clear(this.pos.x, this.pos.z, p.pos.x, p.pos.z)) this.wake(w); return; }
    if (this.dash) { this.moveDash(dt, w); return; }
    if (this.busy > 0) { this.busy -= dt; return; }

    const phase = Math.min(this.def.phases.length - 1, Math.floor((1 - this.hp / this.maxHp) * this.def.phases.length));
    if (phase > this.phase) { this.enrage(phase, w); return; }
    this.rest -= dt;
    if (p.dead) { this.rig.play('Idle_Combat'); return; }
    if (this.rest <= 0 && w.nav.clear(this.pos.x, this.pos.z, p.pos.x, p.pos.z)) {
      const list = this.def.phases[this.phase];
      let next = list[this.step++ % list.length];
      if (next === 'slam' && d > 6) next = list.includes('charge') ? 'charge' : 'leap';
      this.run(next, w);
      this.rest = 0.75 - this.phase * 0.18;
      return;
    }
    if (d > 3.4) {
      let tx = p.pos.x, tz = p.pos.z;
      if (!w.nav.clear(this.pos.x, this.pos.z, tx, tz, true)) { w.nav.next(this.pos.x, this.pos.z, this.way); tx = this.way.x; tz = this.way.z; }
      const a = Math.atan2(tx - this.pos.x, tz - this.pos.z), s = this.def.speed * (1 + this.phase * 0.15);
      w.nav.move(this.pos, Math.sin(a) * s * dt, Math.cos(a) * s * dt, this.radius, true);
      this.turnTo(tx, tz, dt, 6);
      this.rig.play('Walking_A', { time: 0.8 });
    } else { this.turnTo(p.pos.x, p.pos.z, dt, 6); this.rig.play('Idle_Combat'); }
  }

  private enrage(phase: number, w: World) {
    this.phase = phase;
    this.busy = 1.5;
    this.invulnerable = 1.5;
    this.step = 0;
    this.rig.play('Taunt', { loop: false, time: 1.4 });
    this.rig.tint(this.def.tint, 0.07 + phase * 0.1);
    w.audio.play('roar');
    w.stage.shake(0.8);
    w.fx.wave(this.pos.x, this.pos.z, 11, this.color, 0.8);
    w.fx.burst(this.pos.x, 2, this.pos.z, this.color, { count: 90, speed: 13, size: 0.8, life: 0.9 });
    w.pushPlayer(this.pos.x, this.pos.z, 15, 10);
    w.events.toast(`${this.name} grows stronger`, 'bad');
  }

  private moveDash(dt: number, w: World) {
    const s = this.dash!;
    s.t += dt;
    const k = Math.min(1, s.t / s.dur);
    if (s.arc > 0) {
      this.pos.lerpVectors(this.from, new THREE.Vector3(s.x, 0, s.z), k);
      this.pos.y = Math.sin(k * Math.PI) * s.arc;
    } else {
      const nx = this.from.x + (s.x - this.from.x) * k, nz = this.from.z + (s.z - this.from.z) * k;
      w.nav.move(this.pos, nx - this.pos.x, nz - this.pos.z, this.radius, false);
      w.fx.burst(this.pos.x, 0.4, this.pos.z, this.color, { count: 4, speed: 3, size: 0.7 });
      if (!s.hit && this.distanceTo(w.player.pos.x, w.player.pos.z) < this.radius + 1.3) { s.hit = true; w.hurtPlayer(this.damage * 1.2, this.def.element, this); w.pushPlayer(this.pos.x, this.pos.z, 12, 6); }
    }
    if (k >= 1) { this.pos.y = 0; w.nav.move(this.pos, 0, 0, this.radius, true); this.dash = null; s.done(); }
  }

  private run(pattern: BossPattern, w: World) {
    const p = w.player.pos, fast = 1 - this.phase * 0.1, { element } = this.def;
    this.facing = Math.atan2(p.x - this.pos.x, p.z - this.pos.z);
    const hitDisc = (x: number, z: number, r: number, mult: number) => {
      if (Math.hypot(w.player.pos.x - x, w.player.pos.z - z) < r + 0.25) w.hurtPlayer(this.damage * mult, element, this);
    };
    const later = (t: number, fn: () => void) => w.schedule(t, () => { if (!this.dead) fn(); });
    switch (pattern) {
      case 'slam': {
        const r = 2.4 + this.def.scale, windup = 0.95 * fast, x = this.pos.x + Math.sin(this.facing) * r * 0.75, z = this.pos.z + Math.cos(this.facing) * r * 0.75;
        this.rig.play('2H_Melee_Attack_Chop', { loop: false, time: windup / 0.5 });
        w.danger({ kind: 'disc', x, z, r, time: windup }, this.color);
        later(windup, () => { w.slamFx(x, z, r, this.color, 0.55); hitDisc(x, z, r, 1.25); });
        this.busy = windup + 0.65;
        break;
      }
      case 'charge': {
        const windup = 0.8 * fast, length = 15;
        this.rig.play('2H_Melee_Idle');
        w.danger({ kind: 'lane', x: this.pos.x, z: this.pos.z, angle: this.facing, length, r: this.radius + 0.6, time: windup }, this.color);
        const x = this.pos.x + Math.sin(this.facing) * length, z = this.pos.z + Math.cos(this.facing) * length;
        later(windup, () => {
          this.rig.play('1H_Melee_Attack_Stab', { loop: false, time: 0.8 });
          w.audio.play('dodge');
          this.launch(x, z, 0.45, 0, () => { this.busy = 0.35; w.stage.shake(0.25); });
        });
        this.busy = windup + 0.2;
        break;
      }
      case 'leap': {
        const r = 3 + this.def.scale, windup = 1.15 * fast, x = p.x, z = p.z;
        w.danger({ kind: 'disc', x, z, r, time: windup }, this.color);
        this.rig.play('1H_Melee_Attack_Jump_Chop', { loop: false, time: windup * 1.35 });
        this.launch(x, z, windup, 6, () => { w.slamFx(x, z, r, this.color, 0.8); hitDisc(x, z, r, 1.4); this.busy = 0.8; });
        break;
      }
      case 'fan': {
        this.rig.play('Spellcast_Shoot', { loop: false, time: 1 });
        const volleys = 2 + this.phase;
        for (let v = 0; v < volleys; v++) later(0.45 + v * 0.34, () => {
          this.facing = Math.atan2(w.player.pos.x - this.pos.x, w.player.pos.z - this.pos.z);
          const n = 6 + (v % 2);
          for (let i = 0; i < n; i++) w.shots.spawn({ x: this.pos.x, z: this.pos.z, angle: this.facing + (i - (n - 1) / 2) * 0.21, speed: 12, radius: 0.42, life: 2.4, element, damage: this.damage * 0.6, source: this });
          w.audio.play('fire');
        });
        this.busy = 0.75 + volleys * 0.34;
        break;
      }
      case 'ring': {
        this.rig.play('Spellcast_Raise', { loop: false, time: 1.4 });
        const rings = 2 + this.phase;
        for (let v = 0; v < rings; v++) later(0.6 + v * 0.5, () => {
          for (let i = 0; i < 16; i++) w.shots.spawn({ x: this.pos.x, z: this.pos.z, angle: ((i + (v % 2) * 0.5) / 16) * Math.PI * 2, speed: 8.5, radius: 0.42, life: 2.8, element, damage: this.damage * 0.6, source: this });
          w.fx.wave(this.pos.x, this.pos.z, 4, this.color, 0.4);
          w.audio.play('storm');
        });
        this.busy = 0.8 + rings * 0.5;
        break;
      }
      case 'rain': {
        this.rig.play('Spellcast_Long', { loop: false, time: 1.8 });
        for (let i = 0; i < 9 + this.phase * 2; i++) later(0.2 + i * 0.2, () => {
          const spread = i % 3 === 0 ? 0 : 6, x = w.player.pos.x + (Math.random() - 0.5) * 2 * spread, z = w.player.pos.z + (Math.random() - 0.5) * 2 * spread;
          w.danger({ kind: 'disc', x, z, r: 2.5, time: 0.95 }, this.color);
          later(0.72, () => w.fx.beam(x + 3, 14, z - 3, x, 0, z, this.color, 0.5, 0.3));
          later(0.95, () => { w.explosion(x, z, 2.5, element, 0.18); hitDisc(x, z, 2.5, 0.85); });
        });
        this.busy = 1.9;
        break;
      }
      case 'summon': {
        this.rig.play('Spellcast_Summon', { loop: false, time: 1.6 });
        w.audio.play('summon');
        later(0.8, () => {
          const n = Math.min(2 + this.phase, 5 - w.aliveIn(-2));
          for (let i = 0; i < n; i++) { const a = this.facing + (i - (n - 1) / 2) * 1.1; w.summon(this.def.minion, this.pos.x + Math.sin(a) * 3.8, this.pos.z + Math.cos(a) * 3.8, -2); }
        });
        this.busy = 1.5;
        break;
      }
      case 'cross': {
        this.rig.play('2H_Melee_Attack_Slice', { loop: false, time: 1.6 });
        const x = this.pos.x, z = this.pos.z, base = this.facing;
        [0, Math.PI / 4].forEach((off, v) => later(v * 0.75, () => {
          for (let i = 0; i < 4; i++) w.danger({ kind: 'lane', x, z, angle: base + off + (i * Math.PI) / 2, length: 15, r: 1.35, time: 0.85 }, this.color);
          later(0.85, () => {
            w.audio.play('slam');
            w.stage.shake(0.35);
            for (let i = 0; i < 4; i++) {
              const a = base + off + (i * Math.PI) / 2, sx = Math.sin(a), sz = Math.cos(a);
              w.fx.beam(x, 0.6, z, x + sx * 15, 0.6, z + sz * 15, this.color, 0.7, 0.35);
              for (let q = 1; q < 8; q++) w.fx.burst(x + sx * q * 2, 0.4, z + sz * q * 2, this.color, { count: 5, speed: 4, up: 4 });
              const rx = w.player.pos.x - x, rz = w.player.pos.z - z, along = rx * sx + rz * sz;
              if (along > 0 && along < 15 && Math.abs(rx * sz - rz * sx) < 1.6) w.hurtPlayer(this.damage, element, this);
            }
          });
        }));
        this.busy = 2.1;
      }
    }
  }

  private launch(x: number, z: number, dur: number, arc: number, done: () => void) {
    this.from.copy(this.pos);
    this.dash = { x, z, t: 0, dur, arc, hit: false, done };
  }

  onDeath(w: World) {
    this.pos.y = 0;
    this.rig.root.position.y = 0;
    this.rig.play('Death_C_Skeletons', { loop: false, time: 2 });
    w.stage.shake(1);
    w.audio.play('explode');
    for (let i = 0; i < 6; i++) w.schedule(i * 0.16, () => w.fx.burst(this.pos.x, 1.5 + i * 0.3, this.pos.z, this.def.tint, { count: 45, speed: 12, size: 0.9, life: 1 }));
    w.fx.wave(this.pos.x, this.pos.z, 14, this.def.tint, 1);
    w.events.bossEnd(this);
  }
}
