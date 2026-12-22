import * as THREE from 'three';
import type { Assets } from '../core/assets';
import type { Audio } from '../core/audio';
import type { Intent } from '../core/intent';
import { Rng, angleDelta } from '../core/rng';
import { ELEMENT_COLOR, type Element } from '../data/elements';
import { BOSSES, type EnemyId } from '../data/enemies';
import { FLOORS, type FloorDef } from '../data/floors';
import { RARITY, type Item } from '../data/items';
import { Boss } from '../entities/boss';
import { Enemy, type Scaling } from '../entities/enemy';
import type { Mob } from '../entities/mob';
import { Player } from '../entities/player';
import { Projectiles } from '../entities/projectiles';
import { Rig } from '../entities/rig';
import type { Fx } from '../render/fx';
import type { Stage } from '../render/stage';
import { CELL, LAVA, generateDungeon, type Dungeon } from '../world/dungeon';
import { LevelView } from '../world/levelView';
import { Nav, type Obstacle } from '../world/nav';
import { Drops } from './drops';
import { merchantStock, rollItem, rollRarity } from './loot';
import { MAX_POTIONS, type RunState } from './run';
import { MAX_LEVEL, armorReduction, xpForLevel, type Stats } from './stats';

const FLOOR_HP = [1.1, 2.4, 4.4, 6.9, 9.8];
const FLOOR_DAMAGE = [1.15, 1.9, 2.9, 4, 5.2];
const SPIKE_PERIOD = 3.4;
const VIEW_RANGE = 36;

export interface HitOptions { knock?: number; fromX?: number; fromZ?: number; stun?: number; freeze?: boolean; proc?: boolean }
export type Danger = { kind: 'disc'; x: number; z: number; r: number; time: number } | { kind: 'lane'; x: number; z: number; angle: number; length: number; r: number; time: number };
interface Hazard { x: number; z: number; r: number; left: number; damage: number; element: Element; tick: number }
export type Interactable = { kind: 'chest' | 'shrine' | 'merchant' | 'portal'; x: number; z: number; index: number; label: string };

/** Everything the simulation needs to tell the interface. */
export interface WorldEvents {
  toast(text: string, tone?: 'good' | 'bad' | 'plain', color?: string): void;
  number(x: number, y: number, z: number, text: string, style: string): void;
  bossStart(b: Boss): void;
  bossEnd(b: Boss): void;
  levelUp(level: number): void;
  looted(item: Item): void;
  openShop(): void;
  descend(): void;
  died(): void;
  won(): void;
}

const BLESSINGS: { name: string; stats: Partial<Stats>; text: string }[] = [
  { name: 'Fury', stats: { dmgPct: 25 }, text: '+25% damage on this floor' },
  { name: 'Stone', stats: { armor: 45, regen: 2 }, text: '+45 armour and +2 health per second on this floor' },
  { name: 'Gale', stats: { haste: 18, move: 12 }, text: '+18% attack speed and +12% movement on this floor' },
  { name: 'Precision', stats: { crit: 14, critDmg: 30 }, text: '+14% critical chance and +30% critical damage on this floor' },
];

/** One dungeon floor being played: owns all entities on it and the rules between them. */
export class World {
  readonly root = new THREE.Group();
  readonly dungeon: Dungeon;
  readonly floor: FloorDef;
  readonly nav: Nav;
  readonly view: LevelView;
  readonly player: Player;
  readonly mobs: Mob[] = [];
  readonly boss: Boss;
  readonly shots: Projectiles;
  readonly drops: Drops;
  readonly scaling: Scaling;
  readonly rng: Rng;
  readonly shop: Item[];
  readonly dangers: (Danger & { left: number })[] = [];
  readonly seen: Uint8Array;
  readonly isLast: boolean;
  time = 0;
  hitstop = 0;
  target: Interactable | null = null;
  finished = false;
  private readonly tasks: { at: number; run: () => void }[] = [];
  private readonly hazards: Hazard[] = [];
  private readonly breakables: { id: number; o: Obstacle }[] = [];
  private readonly usedShrines = new Set<number>();
  private readonly merchant: Rig;
  private readonly sep = { x: 0, z: 0 };
  private lavaTick = 0;
  private revealAt = -1;

  constructor(readonly assets: Assets, readonly stage: Stage, readonly fx: Fx, readonly audio: Audio, readonly run: RunState, readonly events: WorldEvents) {
    this.floor = FLOORS[run.floor];
    this.isLast = run.floor === FLOORS.length - 1;
    const seed = run.seed + run.floor * 1013 + run.cycle * 77;
    this.rng = new Rng(seed + 5);
    this.dungeon = generateDungeon(this.floor, seed, this.isLast);
    this.nav = new Nav(this.dungeon);
    this.seen = new Uint8Array(this.dungeon.cells.length);
    const tier = (run.hard ? 1.45 : 1) * (1 + run.cycle * 1.4), tierDamage = (run.hard ? 1.65 : 1.25) * (1 + run.cycle * 0.7);
    this.scaling = { hp: FLOOR_HP[run.floor] * tier, damage: FLOOR_DAMAGE[run.floor] * tierDamage, xp: 1 + run.floor * 0.55 };

    this.view = new LevelView(assets, this.dungeon, this.floor, seed, this.isLast);
    this.root.add(this.view.root);
    this.shots = new Projectiles(this.root);
    const coin = assets.props.get('coin')?.[0].geometry;
    if (!coin) throw new Error('Coin prop missing');
    this.drops = new Drops(this.root, coin, assets.propMaterial);

    const { dungeon: d } = this;
    d.props.forEach((p, id) => {
      if (!p.radius) return;
      const o = { x: p.x, z: p.z, r: p.radius };
      this.nav.addObstacle(o);
      if (p.breakable) this.breakables.push({ id, o });
    });
    for (const c of d.chests) this.nav.addObstacle({ x: c.x, z: c.z, r: 0.95 });
    for (const s of d.shrines) this.nav.addObstacle({ x: s.x, z: s.z, r: 0.9 });
    this.nav.addObstacle({ x: d.merchant.x, z: d.merchant.z, r: 0.8 });
    this.merchant = new Rig(assets, 'rogue_hooded', 1.08);
    this.merchant.setGear(['Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Knife', 'Throwable'], []);
    this.merchant.root.position.set(d.merchant.x, 0, d.merchant.z);
    this.merchant.root.rotation.y = Math.PI / 4;
    this.merchant.play('Idle');
    this.root.add(this.merchant.root);

    this.player = new Player(assets, run);
    this.player.pos.set(d.start.x, 0, d.start.z);
    this.root.add(this.player.rig.root);
    for (const s of d.spawns) this.addMob(new Enemy(assets, s.enemy, s.x, s.z, s.room, this.scaling, s.elite, s.dormant));
    this.boss = new Boss(assets, BOSSES[run.floor], d.bossSpawn.x, d.bossSpawn.z, { hp: tier, damage: tierDamage, xp: 1 });
    this.addMob(this.boss);
    this.shop = merchantStock(this.rng, run.cls, this.itemLevel);

    stage.applyFloor(this.floor);
    stage.scene.add(this.root);
    stage.follow(d.start.x, d.start.z, 0, 0, 0, true);
  }

  get itemLevel() { return this.floor.itemLevel + this.run.cycle * 14; }
  private addMob(m: Mob) { this.mobs.push(m); this.root.add(m.rig.root); }
  schedule(delay: number, run: () => void) { this.tasks.push({ at: this.time + delay, run }); }

  update(dtReal: number, intent: Intent) {
    if (this.hitstop > 0) { this.hitstop -= dtReal; dtReal *= 0.08; }
    const dt = dtReal, p = this.player;
    this.time += dt;
    if (!this.finished) this.run.stats.time += dt;
    for (let i = this.tasks.length - 1; i >= 0; i--) if (this.tasks[i].at <= this.time) { const [t] = this.tasks.splice(i, 1); t.run(); }
    for (let i = this.dangers.length - 1; i >= 0; i--) if ((this.dangers[i].left -= dt) <= 0) this.dangers.splice(i, 1);

    this.updateTarget();
    p.update(dt, this, intent);
    this.nav.setGoal(p.pos.x, p.pos.z);
    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs[i], near = m.distanceTo(p.pos.x, p.pos.z) < VIEW_RANGE;
      m.rig.root.visible = near;
      if (near || m.awake) m.update(dt, this);
      if (m.dead && m.corpse > 4.5) { m.rig.dispose(); this.mobs.splice(i, 1); }
    }
    this.shots.update(dt, this);
    this.drops.update(dt, this);
    this.updateHazards(dt);
    this.merchant.update(dt);
    this.reveal();
    this.view.update(dt, p.pos.x, p.pos.z, this.fx);
    this.fx.update(dt);
  }

  // ---- combat: hero to enemies ----

  near(x: number, z: number, r: number): Mob[] { return this.mobs.filter((m) => !m.dead && m.distanceTo(x, z) < r + m.radius); }

  strikeArea(x: number, z: number, r: number, mult: number, element: Element, o: HitOptions = {}) {
    for (const m of this.near(x, z, r)) this.strike(m, mult, element, { fromX: x, fromZ: z, ...o });
    this.breakAt(x, z, r);
  }

  strikeCone(x: number, z: number, angle: number, arc: number, range: number, mult: number, element: Element, o: HitOptions = {}) {
    for (const m of this.near(x, z, range)) {
      const close = m.distanceTo(x, z) < m.radius + 1;
      if (close || Math.abs(angleDelta(angle, Math.atan2(m.pos.x - x, m.pos.z - z))) < arc / 2 + 0.15) this.strike(m, mult, element, { fromX: x, fromZ: z, ...o });
    }
    this.breakAt(x + Math.sin(angle) * range * 0.6, z + Math.cos(angle) * range * 0.6, range * 0.45);
  }

  strike(m: Mob, mult: number, element: Element, o: HitOptions = {}) {
    if (m.dead) return;
    const p = this.player, crit = Math.random() * 100 < p.stats.crit;
    const raw = p.damage * mult * (0.9 + Math.random() * 0.2) * (crit ? 1 + p.stats.critDmg / 100 : 1);
    const dmg = m.absorb(raw);
    if (!m.awake) this.alert(m);
    this.events.number(m.pos.x, m.height, m.pos.z, dmg < 1 ? 'Immune' : String(Math.round(dmg)), crit ? 'crit' : element);
    if (dmg < 1) return;

    m.rig.hitFlash();
    this.fx.burst(m.pos.x, m.height * 0.55, m.pos.z, ELEMENT_COLOR[element], { count: crit ? 16 : 7, speed: crit ? 9 : 6, size: crit ? 0.5 : 0.36, life: 0.32 });
    this.audio.play(crit ? 'crit' : 'hit');
    if (crit) { this.stage.shake(0.1); this.hitstop = Math.max(this.hitstop, 0.045); }
    if (o.knock && !m.isBoss && o.fromX !== undefined && o.fromZ !== undefined) {
      const a = Math.atan2(m.pos.x - o.fromX, m.pos.z - o.fromZ);
      m.knock.set(Math.sin(a) * o.knock, 0, Math.cos(a) * o.knock);
    }
    const freeze = o.freeze || (p.hasPower('rime') && Math.random() < 0.12);
    if (freeze || o.stun) this.stagger(m, o.stun ?? 1.2, freeze);
    if (element === 'fire') { m.burn = 3; m.burnDps = raw * 0.09; m.burnElement = 'fire'; }
    if (element === 'poison') { m.burn = 4; m.burnDps = raw * 0.14; m.burnElement = 'poison'; }
    if (element === 'frost') m.slow = 3;
    if (m instanceof Enemy) m.flinch();

    const leech = p.stats.leech + (p.rage > 0 ? 6 : 0);
    if (leech) p.hp = Math.min(p.stats.hp, p.hp + (Math.min(dmg, m.hp) * leech) / 100);
    this.run.stats.bestHit = Math.max(this.run.stats.bestHit, Math.round(dmg));
    this.damageMob(m, dmg);

    if (crit && o.proc !== false && p.hasPower('tempest')) {
      for (const t of this.near(m.pos.x, m.pos.z, 7).filter((t) => t !== m).slice(0, 3)) {
        this.fx.lightning(m.pos.x, 1.4, m.pos.z, t.pos.x, 1.4, t.pos.z, ELEMENT_COLOR.storm);
        this.strike(t, 0.5, 'storm', { proc: false });
      }
    }
  }

  private stagger(m: Mob, time: number, freeze: boolean) {
    if (m.isBoss) { m.slow = Math.max(m.slow, time); return; }
    m.stun = Math.max(m.stun, time);
    m.frozen = m.frozen || freeze;
    if (freeze) this.fx.burst(m.pos.x, 1, m.pos.z, ELEMENT_COLOR.frost, { count: 18, speed: 3, size: 0.55, life: 0.9 });
    else m.rig.play('Hit_A', { loop: false, time: 0.5, fade: 0.05 });
  }

  /** Damage over time: no numbers, no procs. */
  tickDamage(m: Mob, amount: number, element: Element) {
    if (Math.random() < 0.25) this.fx.spawn(m.pos.x + (Math.random() - 0.5), 0.6 + Math.random() * m.height * 0.7, m.pos.z + (Math.random() - 0.5), 0, 1.8, 0, ELEMENT_COLOR[element], 0.45, 0.5, 0, 0);
    this.damageMob(m, m.absorb(amount));
  }

  private damageMob(m: Mob, dmg: number) {
    this.run.stats.damage += Math.min(dmg, m.hp);
    m.hp -= dmg;
    if (m.hp <= 0) this.kill(m);
  }

  kill(m: Mob) {
    if (m.dead) return;
    m.dead = true;
    m.hp = 0;
    m.onDeath(this);
    this.audio.play('death');
    this.run.stats.kills++;
    this.gainXp(m.xp);
    const { x, z } = m.pos, elite = m instanceof Enemy && m.elite, goldMul = 1 + this.player.stats.gold / 100;
    if (elite) this.run.stats.elites++;
    if (this.player.hasPower('cinder') && !m.isBoss) this.schedule(0.12, () => { this.explosion(x, z, 3, 'fire', 0.1); this.strikeArea(x, z, 3, 0.8, 'fire', { proc: false }); });
    if (m === this.boss) { this.bossSlain(); return; }
    if (Math.random() < 0.45 || elite) this.drops.gold(x, z, Math.round((4 + this.itemLevel * 1.7) * (elite ? 5 : 1) * goldMul * (0.7 + Math.random() * 0.6)));
    if (Math.random() < (elite ? 0.5 : 0.07)) this.drops.potion(x, z);
    if (Math.random() < (elite ? 1 : 0.13)) this.dropItem(x, z, elite ? 1.4 : 0);
  }

  private dropItem(x: number, z: number, luck: number) {
    this.drops.item(x, z, rollItem(this.rng, this.run.cls, this.itemLevel + this.rng.int(0, 2), rollRarity(this.rng, luck)));
  }

  private bossSlain() {
    const { x, z } = this.boss.pos;
    this.hitstop = 0.35;
    this.shots.clearHostile();
    this.dangers.length = 0;
    for (const m of this.mobs) if (!m.dead && m instanceof Enemy && m.room === -2) this.kill(m);
    this.drops.gold(x, z, Math.round((60 + this.itemLevel * 14) * (1 + this.player.stats.gold / 100)));
    this.drops.potion(x, z);
    this.drops.item(x, z, rollItem(this.rng, this.run.cls, this.itemLevel + 2, this.rng.chance(0.3 + this.run.floor * 0.12) ? 'legendary' : 'epic'));
    this.dropItem(x, z, 3);
    this.dropItem(x, z, 3);
    this.schedule(1.4, () => {
      if (this.isLast) { this.drops.ember(this.dungeon.exit.x, this.dungeon.exit.z + 2); this.events.toast('Take back the Ember', 'good'); } else { this.view.openPortal(); this.events.toast('The way down is open', 'good'); }
      this.audio.play('portal');
    });
  }

  // ---- combat: enemies to hero ----

  /** Returns true when the hit connected (used by projectiles to know whether to stop). */
  hurtPlayer(amount: number, element: Element, source?: Mob): boolean {
    const p = this.player;
    if (p.dead || this.finished) return false;
    if (p.invulnerable > 0) return false;
    let dmg = amount * (0.92 + Math.random() * 0.16) * (1 - armorReduction(p.stats.armor, this.run.floor + 1));
    if (p.hasPower('bulwark') && p.hp < p.stats.hp * 0.35) dmg *= 0.5;
    p.hp -= dmg;
    p.invulnerable = 0.22;
    p.rig.hitFlash();
    this.audio.play('hurt');
    this.stage.hurt(Math.min(0.7, 0.18 + (dmg / p.stats.hp) * 2));
    this.stage.shake(Math.min(0.5, 0.12 + (dmg / p.stats.hp) * 1.4));
    this.fx.burst(p.pos.x, 1.3, p.pos.z, ELEMENT_COLOR[element], { count: 12, speed: 6 });
    this.events.number(p.pos.x, 2.6, p.pos.z, `-${Math.round(dmg)}`, 'hurt');
    if (element === 'frost') p.chill = Math.max(p.chill, 0.9);
    if (source && !source.dead && p.stats.thorns) this.damageMob(source, p.stats.thorns * (1 + p.stats.dmgPct / 100));
    if (p.hp <= 0) this.playerDied();
    return true;
  }

  private playerDied() {
    this.player.hp = 0;
    this.player.die();
    this.run.stats.deaths++;
    this.finished = true;
    this.hitstop = 0.5;
    this.audio.play('explode');
    this.events.died();
  }

  pushPlayer(x: number, z: number, force: number, range: number) {
    const p = this.player, dx = p.pos.x - x, dz = p.pos.z - z, d = Math.hypot(dx, dz) || 1;
    if (d < range) p.shove((dx / d) * force, (dz / d) * force);
  }

  healPlayer(amount: number) {
    const p = this.player;
    p.hp = Math.min(p.stats.hp, p.hp + amount);
    this.events.number(p.pos.x, 2.8, p.pos.z, `+${Math.round(amount)}`, 'heal');
    this.fx.burst(p.pos.x, 0.6, p.pos.z, 0x7dff9a, { count: 24, speed: 2.4, up: 3, gravity: 0, size: 0.5, life: 0.8 });
  }

  drinkPotion() {
    const p = this.player;
    if (p.potionCooldown > 0) return;
    if (this.run.potions <= 0 || p.hp >= p.stats.hp * 0.99) { this.audio.play('deny'); p.potionCooldown = 0.3; return; }
    this.run.potions--;
    p.potionCooldown = 1;
    this.audio.play('potion');
    this.healPlayer(p.stats.hp * 0.45);
  }

  // ---- shared effects ----

  /** Shows a warning on the floor and remembers it, so the autopilot can dodge it too. */
  danger(d: Danger, color: number) {
    this.dangers.push({ ...d, left: d.time });
    if (d.kind === 'disc') this.fx.warnDisc(d.x, d.z, d.r, d.time, color); else this.fx.warnLane(d.x, d.z, d.angle, d.length, d.r * 2, d.time, color);
  }

  slamFx(x: number, z: number, r: number, color: number, shake: number) {
    this.audio.play('slam');
    this.stage.shake(shake);
    this.fx.wave(x, z, r * 1.25, color, 0.45);
    this.fx.flash(x, 1.5, z, color, 90, 0.25);
    this.fx.burst(x, 0.3, z, color, { count: 30, speed: 9, up: 4, spread: r * 0.7, size: 0.55 });
    this.fx.burst(x, 0.3, z, 0x9a8a78, { count: 20, speed: 5, up: 2, spread: r, size: 0.6 });
  }

  explosion(x: number, z: number, r: number, element: Element, shake = 0.35, quiet = false) {
    const color = ELEMENT_COLOR[element];
    this.audio.play(quiet ? 'hit' : 'explode');
    this.stage.shake(shake);
    this.fx.wave(x, z, r * 1.2, color, 0.4);
    this.fx.flash(x, 2, z, color, 40 * r, 0.35);
    this.fx.burst(x, 0.8, z, color, { count: Math.round(12 * r), speed: r * 3, size: 0.35 + r * 0.16, life: 0.55, gravity: -3, spread: r * 0.3 });
  }

  addHazard(x: number, z: number, r: number, time: number, damage: number, element: Element) { this.hazards.push({ x, z, r, left: time, damage, element, tick: 0.4 }); }

  private updateHazards(dt: number) {
    const p = this.player;
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.left -= dt; h.tick -= dt;
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * h.r;
      this.fx.spawn(h.x + Math.cos(a) * r, 0.15, h.z + Math.sin(a) * r, 0, 1.6, 0, ELEMENT_COLOR[h.element], 0.75, 0.55, 0, 0);
      if (h.tick <= 0 && Math.hypot(p.pos.x - h.x, p.pos.z - h.z) < h.r) { h.tick = 0.6; this.hurtPlayer(h.damage, h.element); }
      if (h.left <= 0) this.hazards.splice(i, 1);
    }
    this.lavaTick -= dt;
    if (this.lavaTick <= 0 && p.pos.y < 0.2 && !p.dead && this.nav.cellAt(p.pos.x, p.pos.z) === LAVA) { this.lavaTick = 0.45; this.hurtPlayer(p.stats.hp * 0.13, 'fire'); }
    this.dungeon.spikes.forEach((s, i) => {
      const t = (this.time + i * 0.8) % SPIKE_PERIOD;
      const raise = t < 2 ? 0 : t < 2.5 ? 0.12 : t < 2.6 ? 0.12 + (t - 2.5) * 8.8 : t < 3.1 ? 1 : 1 - (t - 3.1) / 0.3;
      this.view.setSpikes(i, raise);
      if (raise < 0.6) return;
      if (Math.max(Math.abs(p.pos.x - s.x), Math.abs(p.pos.z - s.z)) < 1.4) this.hurtPlayer(13 * this.scaling.damage, 'phys');
      for (const m of this.mobs) if (!m.dead && !m.isBoss && m.awake && Math.max(Math.abs(m.pos.x - s.x), Math.abs(m.pos.z - s.z)) < 1.2) this.tickDamage(m, m.maxHp * 0.5 * dt, 'phys');
    });
  }

  spikeRaised(x: number, z: number): boolean {
    return this.dungeon.spikes.some((s, i) => Math.max(Math.abs(x - s.x), Math.abs(z - s.z)) < 1.9 && (this.time + i * 0.8) % SPIKE_PERIOD > 1.5);
  }

  /** Smashes barrels and crates in a radius. */
  breakAt(x: number, z: number, r: number): boolean {
    let any = false;
    for (let i = this.breakables.length - 1; i >= 0; i--) {
      const { id, o } = this.breakables[i];
      if (Math.hypot(o.x - x, o.z - z) > r + o.r) continue;
      any = true;
      this.breakables.splice(i, 1);
      this.nav.removeObstacle(o);
      this.view.breakProp(id);
      this.audio.play('break');
      this.fx.burst(o.x, 0.9, o.z, 0xc08a4a, { count: 26, speed: 8, size: 0.4, spread: 0.8, life: 0.6 });
      if (Math.random() < 0.55) this.drops.gold(o.x, o.z, Math.round(3 + this.itemLevel * 1.3));
      if (Math.random() < 0.08) this.drops.potion(o.x, o.z);
    }
    return any;
  }

  // ---- encounters ----

  alert(m: Mob) {
    if (m instanceof Boss) { m.wake(this); return; }
    if (!(m instanceof Enemy)) return;
    m.wake();
    if (m.elite) this.events.toast(`Elite: ${m.name}`, 'bad');
    for (const o of this.mobs) if (o instanceof Enemy && !o.awake && o.room === m.room && o.distanceTo(m.pos.x, m.pos.z) < 11) o.wake();
  }

  aliveIn(room: number) { return this.mobs.filter((m) => !m.dead && m instanceof Enemy && m.room === room).length; }

  summon(id: EnemyId, x: number, z: number, room: number) {
    const at = { x: this.boss.pos.x, z: this.boss.pos.z };
    const ok = this.nav.cellAt(x, z) === 1;
    const e = new Enemy(this.assets, id, ok ? x : at.x, ok ? z : at.z, room, { ...this.scaling, xp: this.scaling.xp * 0.3 });
    e.emerge();
    this.addMob(e);
    this.fx.burst(e.pos.x, 0.3, e.pos.z, 0x9be15d, { count: 20, speed: 4, up: 3 });
  }

  /** Steering push that keeps a pack from stacking into one body. */
  separation(self: Mob): { x: number; z: number } {
    this.sep.x = this.sep.z = 0;
    for (const m of this.mobs) {
      if (m === self || m.dead) continue;
      const dx = self.pos.x - m.pos.x, dz = self.pos.z - m.pos.z, min = self.radius + m.radius + 0.7, d = Math.hypot(dx, dz);
      if (d < min && d > 0.001) { const k = (1 - d / min) * 1.8; this.sep.x += (dx / d) * k; this.sep.z += (dz / d) * k; }
    }
    return this.sep;
  }

  // ---- progression and interaction ----

  private gainXp(amount: number) {
    const r = this.run;
    if (r.level >= MAX_LEVEL) return;
    r.xp += amount;
    while (r.level < MAX_LEVEL && r.xp >= xpForLevel(r.level)) {
      r.xp -= xpForLevel(r.level);
      r.level++;
      r.points++;
      this.player.refresh();
      this.player.hp = this.player.stats.hp;
      this.audio.play('level');
      this.fx.wave(this.player.pos.x, this.player.pos.z, 7, 0xffd977, 0.9);
      this.fx.burst(this.player.pos.x, 0.4, this.player.pos.z, 0xffd977, { count: 60, speed: 5, up: 7, size: 0.6, life: 1, gravity: -5 });
      this.events.levelUp(r.level);
    }
    if (r.level >= MAX_LEVEL) r.xp = 0;
  }

  collect(kind: string, amount: number, item?: Item) {
    if (kind === 'gold') { this.run.gold += amount; this.run.stats.gold += amount; this.audio.play('coin'); this.events.number(this.player.pos.x, 2.4, this.player.pos.z, `+${amount}`, 'gold'); }
    if (kind === 'potion') { this.run.potions = Math.min(MAX_POTIONS, this.run.potions + 1); this.audio.play('potion'); }
    if (kind === 'item' && item) { this.run.bag.push(item); this.audio.play('loot'); this.events.toast(item.name, 'plain', RARITY[item.rarity].color); this.events.looted(item); }
    if (kind === 'ember') { this.finished = true; this.audio.play('holy'); this.fx.wave(this.player.pos.x, this.player.pos.z, 20, 0xff9a3a, 1.6); this.player.rig.play('Cheer'); this.events.won(); }
  }

  private updateTarget() {
    const p = this.player.pos, d = this.dungeon;
    const options: Interactable[] = [
      ...d.chests.map((c, index) => ({ kind: 'chest' as const, x: c.x, z: c.z, index, label: 'Open chest' })).filter((c) => !this.view.chests[c.index].opened),
      ...d.shrines.map((c, index) => ({ kind: 'shrine' as const, x: c.x, z: c.z, index, label: 'Pray at the shrine' })).filter((c) => !this.usedShrines.has(c.index)),
      { kind: 'merchant', x: d.merchant.x, z: d.merchant.z, index: 0, label: 'Trade with Ferren' },
    ];
    if (this.view.portalOpen && !this.isLast) options.push({ kind: 'portal', x: d.exit.x, z: d.exit.z, index: 0, label: 'Descend' });
    this.target = options.find((o) => Math.hypot(o.x - p.x, o.z - p.z) < 3) ?? null;
  }

  interact() {
    const t = this.target;
    if (!t || this.player.dead || this.finished) return;
    if (t.kind === 'merchant') this.events.openShop();
    if (t.kind === 'portal') { this.finished = true; this.audio.play('portal'); this.events.descend(); }
    if (t.kind === 'chest') {
      const chest = this.view.chests[t.index], gold = this.dungeon.chests[t.index].gold;
      chest.opened = true;
      this.audio.play('chest');
      this.fx.burst(t.x, 1.2, t.z, 0xffd257, { count: 40, speed: 5, up: 5, size: 0.5, life: 0.9 });
      this.schedule(0.3, () => {
        this.drops.gold(t.x, t.z, Math.round((18 + this.itemLevel * 6) * (gold ? 2 : 1)));
        for (let i = 0; i < (gold ? 3 : 1); i++) this.dropItem(t.x, t.z, gold ? 2.6 : 1.2);
        if (gold) this.drops.potion(t.x, t.z);
      });
    }
    if (t.kind === 'shrine') {
      this.usedShrines.add(t.index);
      const b = this.rng.pick(BLESSINGS);
      this.player.blessing = b;
      this.player.refresh();
      this.healPlayer(this.player.stats.hp);
      this.audio.play('holy');
      this.view.shrineOrbs[t.index].visible = false;
      this.fx.wave(t.x, t.z, 9, this.floor.accent, 0.9);
      this.events.toast(`Blessing of ${b.name}: ${b.text}`, 'good');
    }
  }

  private reveal() {
    const p = this.player.pos, cell = this.nav.cellIndex(p.x, p.z);
    if (cell === this.revealAt) return;
    this.revealAt = cell;
    const cx = Math.round(p.x / CELL), cz = Math.round(p.z / CELL), size = this.dungeon.size;
    for (let z = cz - 4; z <= cz + 4; z++) for (let x = cx - 4; x <= cx + 4; x++) {
      if (x < 0 || z < 0 || x >= size || z >= size || this.seen[z * size + x]) continue;
      if (this.dungeon.cells[z * size + x] && this.nav.clear(p.x, p.z, x * CELL, z * CELL)) this.seen[z * size + x] = 1;
    }
  }

  /** Combat intensity from 0 to 1; drives the music. */
  get heat(): number {
    if (this.boss.awake && !this.boss.dead) return 1;
    return Math.min(0.75, this.mobs.filter((m) => m.awake && !m.dead).length * 0.2);
  }

  dispose() {
    this.mobs.forEach((m) => m.rig.dispose());
    this.player.rig.dispose();
    this.merchant.dispose();
    this.shots.dispose();
    this.drops.dispose();
    this.view.dispose();
    this.fx.clear();
    this.root.removeFromParent();
  }
}
