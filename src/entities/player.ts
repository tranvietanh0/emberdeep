import * as THREE from 'three';
import type { Assets } from '../core/assets';
import type { Intent } from '../core/intent';
import { angleDelta, damp } from '../core/rng';
import { CLASSES, SKILL_SLOTS, type ClassDef, type SkillSlot } from '../data/classes';
import { RARITIES, RARITY } from '../data/items';
import { computeStats, type Stats } from '../systems/stats';
import type { RunState } from '../systems/run';
import type { World } from '../systems/world';
import { basicAttack, castSkill } from '../systems/skills';
import { Rig } from './rig';

/** One committed move: an attack, a skill or a dodge. */
export interface Action {
  dur: number;
  /** Callbacks fired once when the action clock passes `at` seconds. */
  marks: { at: number; run: () => void }[];
  /** Fraction of walking speed kept during the action. */
  move: number;
  vx?: number;
  vz?: number;
  arc?: number;
  invulnerable?: boolean;
  /** Full-body actions override the legs even while moving. */
  full?: boolean;
  spin?: number;
  kind: 'attack' | 'skill' | 'dodge';
}

export const DODGE_CHARGES = 2;
const DODGE_RECHARGE = 1.5;

export class Player {
  readonly pos = new THREE.Vector3();
  readonly radius = 0.6;
  readonly def: ClassDef;
  readonly rig: Rig;
  readonly cooldowns: Record<SkillSlot, number> = { q: 0, e: 0, r: 0 };
  readonly maxCooldowns: Record<SkillSlot, number> = { q: 1, e: 1, r: 1 };
  stats!: Stats;
  hp = 1;
  dead = false;
  facing = Math.PI / 4;
  dodges = DODGE_CHARGES;
  dodgeTimer = 0;
  invulnerable = 0;
  chill = 0;
  rage = 0;
  combo = 0;
  potionCooldown = 0;
  blessing: { name: string; stats: Partial<Stats> } | null = null;
  private action: Action | null = null;
  private clock = 0;
  private spin = 0;
  private readonly push = new THREE.Vector3();

  constructor(assets: Assets, readonly run: RunState) {
    this.def = CLASSES[run.cls];
    this.rig = new Rig(assets, this.def.model, 1.08);
    this.rig.setGear(this.def.handheld, this.def.gear);
    this.rig.play(this.def.idle);
    this.refresh();
    this.hp = this.stats.hp;
  }

  /** Recomputes stats after gear, level, talents or blessings change. Keeps the health ratio. */
  refresh() {
    const ratio = this.stats ? this.hp / this.stats.hp : 1;
    this.stats = computeStats(this.run.cls, this.run.level, this.run.gear, this.run.talents);
    for (const [k, v] of Object.entries(this.blessing?.stats ?? {})) this.stats[k as keyof Stats] += v;
    this.hp = Math.min(this.stats.hp, ratio * this.stats.hp);
    const w = this.run.gear.weapon;
    const glow = w ? RARITIES.indexOf(w.rarity) : 0;
    this.rig.tint(w ? RARITY[w.rarity].hex : 0, glow >= 3 ? 0.07 : 0);
  }

  hasPower(id: string) { return Object.values(this.run.gear).some((i) => i?.power === id); }
  get damage(): number {
    let pct = this.stats.dmgPct + (this.rage > 0 ? 50 : 0);
    if (this.hasPower('midas')) pct += Math.min(30, this.run.gold / 100);
    return this.stats.dmg * (1 + pct / 100);
  }
  get haste(): number { return 1 + (this.stats.haste + (this.rage > 0 ? 30 : 0)) / 100; }
  get busy(): boolean { return this.action !== null; }
  get mastery() { return (slot: SkillSlot) => this.run.talents[slot] ?? 0; }

  start(a: Action) { this.action = a; this.clock = 0; this.spin = 0; }
  faceTo(x: number, z: number) { this.facing = Math.atan2(x - this.pos.x, z - this.pos.z); }
  shove(x: number, z: number) { this.push.set(x, 0, z); }

  update(dt: number, w: World, i: Intent) {
    this.rig.update(dt);
    if (this.dead) return;
    this.tickTimers(dt);
    const { stats } = this;
    this.hp = Math.min(stats.hp, this.hp + stats.regen * dt);

    if (i.dodge) this.dodge(w, i);
    if (i.potion) w.drinkPotion();
    if (i.interact) w.interact();
    if (!this.action || this.action.kind === 'attack') {
      if (i.skill) castSkill(w, this, i.skill, i);
      else if (i.attack && !this.action) basicAttack(w, this, i);
    }

    const len = Math.hypot(i.moveX, i.moveZ), moving = len > 0.05;
    const speed = this.def.speed * (1 + stats.move / 100) * (this.chill > 0 ? 0.6 : 1) * (this.action ? this.action.move : 1);
    let vx = moving ? (i.moveX / Math.max(1, len)) * speed : 0, vz = moving ? (i.moveZ / Math.max(1, len)) * speed : 0;
    if (this.action) { vx += this.action.vx ?? 0; vz += this.action.vz ?? 0; }
    w.nav.move(this.pos, (vx + this.push.x) * dt, (vz + this.push.z) * dt, this.radius, false);
    this.push.multiplyScalar(Math.exp(-7 * dt));

    if (this.action) this.runAction(dt);
    else if (moving) this.facing += angleDelta(this.facing, Math.atan2(i.moveX, i.moveZ)) * damp(16, dt);
    this.animate(moving);

    this.rig.root.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.rig.root.rotation.y = this.facing + this.spin;
  }

  private tickTimers(dt: number) {
    for (const s of SKILL_SLOTS) this.cooldowns[s] = Math.max(0, this.cooldowns[s] - dt);
    this.invulnerable -= dt; this.chill -= dt; this.rage -= dt; this.potionCooldown -= dt;
    if (this.dodges < DODGE_CHARGES && (this.dodgeTimer += dt) >= DODGE_RECHARGE) { this.dodges++; this.dodgeTimer = 0; }
  }

  private runAction(dt: number) {
    const a = this.action!;
    const before = this.clock;
    this.clock += dt;
    if (a.spin) this.spin += a.spin * dt;
    if (a.arc) this.pos.y = Math.max(0, Math.sin(Math.min(1, this.clock / a.dur) * Math.PI) * a.arc);
    if (a.invulnerable) this.invulnerable = Math.max(this.invulnerable, 0.05);
    for (const m of a.marks) if (before <= m.at && this.clock > m.at) m.run();
    if (this.clock >= a.dur && this.action === a) { this.action = null; this.pos.y = 0; this.spin = 0; }
  }

  private animate(moving: boolean) {
    const loco = moving ? this.def.run : this.def.idle;
    if (!this.action) this.rig.play(loco, { fade: 0.16 });
    else if (!this.action.full && moving) this.rig.play(this.def.run, { layer: 'lower', fade: 0.16 });
  }

  private dodge(w: World, i: Intent) {
    if (this.dodges <= 0 || this.action?.kind === 'dodge' || (this.action?.arc ?? 0) > 0) return;
    this.dodges--;
    const moving = Math.hypot(i.moveX, i.moveZ) > 0.1;
    if (moving) this.facing = Math.atan2(i.moveX, i.moveZ);
    this.rig.play('Dodge_Forward', { loop: false, time: 0.34, fade: 0.04 });
    w.audio.play('dodge');
    w.fx.burst(this.pos.x, 0.3, this.pos.z, 0xcbbfa8, { count: 10, speed: 3, size: 0.35, up: 0.6 });
    this.start({ kind: 'dodge', dur: 0.32, marks: [], move: 0, vx: Math.sin(this.facing) * 19, vz: Math.cos(this.facing) * 19, invulnerable: true, full: true });
  }

  die() {
    this.dead = true;
    this.action = null;
    this.pos.y = 0;
    this.rig.root.position.y = 0;
    this.rig.play('Death_A', { loop: false });
  }
}
