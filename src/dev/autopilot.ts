import { idleIntent, type Intent } from '../core/intent';
import { SKILL_SLOTS } from '../data/classes';
import { SLOTS } from '../data/items';
import { TALENTS } from '../data/talents';
import type { Mob } from '../entities/mob';
import { buy, equip, learn, sell, upgrade } from '../systems/inventory';
import { buyValue, isUpgrade } from '../systems/loot';
import type { World } from '../systems/world';
import { Nav } from '../world/nav';

/**
 * Plays the game through the same Intent interface as a human.
 * Used to prove that every class can go from the title screen to the ending: ?autoplay=knight&speed=6&care=0.5
 */
export class Autopilot {
  private nav: Nav;
  private readonly way = { x: 0, z: 0 };
  private stuck = 0;
  private lastX = 0;
  private lastZ = 0;
  private sample = 0;
  private wiggle = 0;
  private side = 1;

  private readonly ignored = new Set<unknown>();
  private readonly judged = new Set<unknown>();

  /** `care` is the chance to react to each warning: 1 plays cleanly, 0.4 is closer to a first-time player. */
  constructor(private readonly w: World, private readonly care = 1) { this.nav = this.copyNav(); }

  private copyNav(): Nav {
    const d = this.w.dungeon, nav = new Nav(d);
    d.props.forEach((p) => { if (p.radius) nav.addObstacle({ x: p.x, z: p.z, r: p.radius }); });
    [...d.chests, ...d.shrines, d.merchant].forEach((c) => nav.addObstacle({ x: c.x, z: c.z, r: 0.95 }));
    return nav;
  }

  think(dt: number): Intent {
    const { w } = this, i = idleIntent(), p = w.player, { x, z } = p.pos;
    this.outfit();
    if (p.hp < p.stats.hp * 0.5 && w.run.potions > 0) i.potion = true;
    const foes = w.mobs.filter((m) => !m.dead && m.awake && m.distanceTo(x, z) < 16 && w.nav.clear(x, z, m.pos.x, m.pos.z)).sort((a, b) => a.distanceTo(x, z) - b.distanceTo(x, z));
    if (foes.length) this.fight(i, foes); else this.explore(i);
    this.evade(i);
    this.unstick(i, dt);
    return i;
  }

  private fight(i: Intent, foes: Mob[]) {
    const { w } = this, p = w.player, t = foes[0], d = t.distanceTo(p.pos.x, p.pos.z), ranged = p.def.basic.kind === 'bolt';
    i.aimX = t.pos.x; i.aimZ = t.pos.z;
    const dx = (t.pos.x - p.pos.x) / (d || 1), dz = (t.pos.z - p.pos.z) / (d || 1);
    const want = ranged ? 8.5 : (p.def.basic.range ?? 3) * 0.7 + t.radius;
    i.attack = d < (ranged ? 15 : (p.def.basic.range ?? 3) + t.radius);
    if (d > want + 0.6) { i.moveX = dx; i.moveZ = dz; } else if (ranged && d < want - 2) { i.moveX = -dx + dz * this.side * 0.8; i.moveZ = -dz - dx * this.side * 0.8; } else { i.moveX = dz * this.side * 0.6; i.moveZ = -dx * this.side * 0.6; }
    const near = foes.filter((f) => f.distanceTo(p.pos.x, p.pos.z) < 6).length;
    for (const s of SKILL_SLOTS) {
      const def = p.def.skills[s];
      if (p.cooldowns[s] > 0 || w.run.level < def.unlock || def.kind === 'blink') continue;
      if (t.isBoss || near >= 2 || (def.kind !== 'nova' && def.kind !== 'whirl' && s === 'q')) { if (d < 7) { i.skill = s; break; } }
    }
  }

  private explore(i: Intent) {
    const { w } = this, d = w.dungeon, p = w.player.pos;
    const goals: { x: number; z: number }[] = [];
    const loot = w.drops.live.filter((q) => q.kind === 'ember' || ((q.kind !== 'item' || w.run.bag.length < 24) && (q.kind !== 'potion' || w.run.potions < 5)));
    goals.push(...loot.map((q) => q.mesh.position).filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 14 || w.boss.dead));
    if (!goals.length) goals.push(...d.chests.filter((_, n) => !w.view.chests[n].opened).filter((c) => !w.mobs.some((m) => !m.dead && Math.hypot(m.pos.x - c.x, m.pos.z - c.z) < 12)));
    if (!goals.length) goals.push(...w.mobs.filter((m) => !m.dead && !m.isBoss).map((m) => m.pos));
    if (!goals.length) goals.push(...d.shrines.filter((_, n) => w.view.shrineOrbs[n].visible));
    if (!goals.length && !w.boss.dead) goals.push(w.boss.pos);
    if (!goals.length) goals.push(d.exit);
    const goal = goals.reduce((a, b) => (Math.hypot(a.x - p.x, a.z - p.z) <= Math.hypot(b.x - p.x, b.z - p.z) ? a : b));
    const range = Math.hypot(goal.x - p.x, goal.z - p.z);
    this.nav.setGoal(goal.x, goal.z);
    const to = range < 4.5 && w.nav.clear(p.x, p.z, goal.x, goal.z, true) ? goal : this.nav.next(p.x, p.z, this.way);
    const len = Math.hypot(to.x - p.x, to.z - p.z) || 1;
    i.moveX = (to.x - p.x) / len; i.moveZ = (to.z - p.z) / len;
    i.aimX = to.x; i.aimZ = to.z;
    // Wait for spikes to drop instead of walking onto them.
    if (w.spikeRaised(p.x + i.moveX * 2.4, p.z + i.moveZ * 2.4) && !w.spikeRaised(p.x, p.z)) i.moveX = i.moveZ = 0;
    if (w.target && w.target.kind !== 'merchant') i.interact = true;
  }

  /** Reads the same warnings a player sees and rolls out late, like a person would. */
  private evade(i: Intent) {
    const { w } = this, p = w.player.pos;
    for (const d of w.dangers) {
      if (d.left > 0.5) continue;
      if (!this.judged.has(d)) { this.judged.add(d); if (Math.random() > this.care) this.ignored.add(d); }
      if (this.ignored.has(d)) continue;
      const rx = p.x - d.x, rz = p.z - d.z;
      let ax = 0, az = 0;
      if (d.kind === 'disc') {
        const len = Math.hypot(rx, rz);
        if (len > d.r + 0.8) continue;
        ax = len > 0.1 ? rx / len : 1; az = len > 0.1 ? rz / len : 0;
      } else {
        const sx = Math.sin(d.angle), sz = Math.cos(d.angle), along = rx * sx + rz * sz, off = rx * sz - rz * sx;
        if (along < -0.8 || along > d.length + 0.8 || Math.abs(off) > d.r + 0.8) continue;
        const s = Math.sign(off || 1); ax = sz * s; az = -sx * s;
      }
      if (!w.nav.clear(p.x, p.z, p.x + ax * 4, p.z + az * 4, true)) { [ax, az] = [az, -ax]; if (!w.nav.clear(p.x, p.z, p.x + ax * 4, p.z + az * 4, true)) { ax = -ax; az = -az; } }
      i.moveX = ax; i.moveZ = az;
      if (d.left < 0.3) i.dodge = true;
      return;
    }
  }

  private unstick(i: Intent, dt: number) {
    const p = this.w.player.pos;
    this.sample += dt;
    if (this.sample > 0.5) {
      this.stuck = Math.hypot(p.x - this.lastX, p.z - this.lastZ) < 0.5 && Math.hypot(i.moveX, i.moveZ) > 0.5 ? this.stuck + 1 : 0;
      this.sample = 0; this.lastX = p.x; this.lastZ = p.z;
      if (this.stuck >= 2) { this.wiggle = 0.5; this.side *= -1; }
    }
    if (this.wiggle <= 0) return;
    this.wiggle -= dt;
    i.attack = true;
    [i.moveX, i.moveZ] = [i.moveZ * this.side, -i.moveX * this.side];
  }

  private outfit() {
    const { run, player, shop } = this.w;
    let changed = false;
    for (const item of [...run.bag]) { if (isUpgrade(item, run.gear[item.slot])) changed = equip(run, item) || changed; else changed = sell(run, item, false) || changed; }
    for (const t of TALENTS) while (learn(run, t.id)) changed = true;
    if (this.w.time < 1) {
      for (const item of [...shop]) if (isUpgrade(item, run.gear[item.slot]) && run.gold >= buyValue(item)) changed = buy(run, shop, item) || changed;
      for (const s of SLOTS) { const g = run.gear[s]; if (g && upgrade(run, g)) changed = true; }
    }
    if (changed) player.refresh();
  }
}
