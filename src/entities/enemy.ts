import type { Assets } from '../core/assets';
import { ELITES, ENEMIES, type EliteId, type EnemyDef, type EnemyId } from '../data/enemies';
import { ELEMENT_COLOR } from '../data/elements';
import type { World } from '../systems/world';
import { Mob } from './mob';
import { Rig } from './rig';

const DANGER = 0xff3a20;
type State = 'dormant' | 'rising' | 'idle' | 'chase' | 'windup' | 'recover' | 'lunge';

export interface Scaling { hp: number; damage: number; xp: number }

export class Enemy extends Mob {
  readonly isBoss = false;
  readonly name: string;
  readonly def: EnemyDef;
  state: State;
  private t = 0;
  private cooldown = Math.random() * 0.8;
  private strafe = Math.random() < 0.5 ? 1 : -1;
  private fire = 0;
  private struck = false;
  private aimX = 0;
  private aimZ = 0;
  private readonly damage: number;
  private readonly way = { x: 0, z: 0 };

  constructor(assets: Assets, id: EnemyId, x: number, z: number, readonly room: number, scale: Scaling, override readonly elite?: EliteId, dormant = false) {
    const def = ENEMIES[id], size = def.scale * (elite ? 1.28 : 1);
    super(new Rig(assets, def.model, size), Math.round(def.hp * scale.hp * (elite ? 3.6 : 1)), def.radius * (elite ? 1.2 : 1), 2.1 * size, Math.round(def.xp * scale.xp * (elite ? 4 : 1)), x, z);
    this.def = def;
    this.damage = def.damage * scale.damage * (elite ? 1.3 : 1);
    this.name = elite ? `${ELITES[elite].name} ${def.name}` : def.name;
    def.arms.forEach(([bone, prop]) => this.rig.attach(bone, prop));
    this.rig.tint(elite ? ELITES[elite].color : def.tint ?? 0x8fd8ff, elite ? 0.16 : def.tint ? 0.14 : 0.01);
    this.state = dormant ? 'dormant' : 'idle';
    this.rig.play(dormant ? 'Skeletons_Inactive_Floor_Pose' : 'Idle_Combat');
  }

  absorb(damage: number) { return this.elite === 'warded' ? damage * 0.62 : damage; }

  wake() {
    if (this.awake || this.dead) return;
    this.awake = true;
    if (this.state === 'dormant') { this.state = 'rising'; this.t = 1.1; this.rig.play('Skeletons_Awaken_Floor', { loop: false, time: 1.1 }); } else this.state = 'chase';
  }

  /** Used for summoned minions that claw out of the ground. */
  emerge() { this.awake = true; this.state = 'rising'; this.t = 0.9; this.rig.play('Spawn_Ground', { loop: false, time: 0.9, fade: 0 }); }

  think(dt: number, w: World) {
    const p = w.player, d = this.distanceTo(p.pos.x, p.pos.z);
    this.cooldown -= dt * (this.elite === 'frenzied' ? 1.8 : 1);
    this.t -= dt;
    switch (this.state) {
      case 'dormant':
      case 'idle':
        if (!p.dead && d < (this.state === 'dormant' ? 9 : 14) && w.nav.clear(this.pos.x, this.pos.z, p.pos.x, p.pos.z)) w.alert(this);
        return;
      case 'rising':
        if (this.t <= 0) this.state = 'chase';
        return;
      case 'chase': this.chase(dt, w, d); return;
      case 'windup':
        if (this.def.attack !== 'slam' && this.def.attack !== 'lunge') this.turnTo(p.pos.x, p.pos.z, dt, 5);
        if (this.t <= 0) this.strike(w);
        return;
      case 'lunge': {
        w.nav.move(this.pos, Math.sin(this.facing) * 26 * dt, Math.cos(this.facing) * 26 * dt, this.radius, true);
        if (!this.struck && d < this.radius + 1.3) { this.struck = true; w.hurtPlayer(this.damage, this.def.element, this); this.onHit(w); }
        if (this.t <= 0) this.recover(0.55);
        return;
      }
      case 'recover': if (this.t <= 0) this.state = 'chase';
    }
  }

  private recover(time: number) { this.state = 'recover'; this.t = time; this.cooldown = this.def.cooldown * (0.8 + Math.random() * 0.4); }

  private chase(dt: number, w: World, d: number) {
    const p = w.player;
    if (p.dead) { this.rig.play('Idle_Combat'); return; }
    if (this.elite === 'molten' && (this.fire -= dt) <= 0) { this.fire = 1.1; w.addHazard(this.pos.x, this.pos.z, 1.7, 3, this.damage * 0.45, 'fire'); }
    const sees = d < 24 && w.nav.clear(this.pos.x, this.pos.z, p.pos.x, p.pos.z, true);
    const ranged = this.def.attack === 'shoot' || this.def.attack === 'summon';
    if (sees && d < this.def.range + p.radius && this.cooldown <= 0) { this.begin(w); return; }

    let tx = p.pos.x, tz = p.pos.z;
    if (!sees) { w.nav.next(this.pos.x, this.pos.z, this.way); tx = this.way.x; tz = this.way.z; }
    let dx = tx - this.pos.x, dz = tz - this.pos.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    if (ranged && sees && d < this.def.range * 0.9) {
      // Ranged foes circle, and back off when crowded.
      const back = d < 5.5 ? -1 : 0;
      [dx, dz] = [dx * back + dz * this.strafe * 0.7, dz * back - dx * this.strafe * 0.7];
      if (Math.random() < dt * 0.4) this.strafe *= -1;
    } else if (!ranged && d < this.def.range * 0.75 && sees) { this.turnTo(p.pos.x, p.pos.z, dt); this.rig.play('Idle_Combat'); return; }
    const sep = w.separation(this);
    dx += sep.x; dz += sep.z;
    const speed = this.def.speed * (this.elite === 'frenzied' ? 1.35 : 1) * (ranged && sees && d < this.def.range ? 0.6 : 1);
    w.nav.move(this.pos, dx * speed * dt, dz * speed * dt, this.radius, true);
    if (ranged && sees) this.turnTo(p.pos.x, p.pos.z, dt); else this.turnTo(this.pos.x + dx, this.pos.z + dz, dt);
    this.rig.play(this.def.run);
  }

  private begin(w: World) {
    const { attack, clip } = this.def, p = w.player.pos;
    const windup = this.def.windup * (this.elite === 'frenzied' ? 0.8 : 1);
    this.state = 'windup';
    this.t = windup;
    this.struck = false;
    this.facing = Math.atan2(p.x - this.pos.x, p.z - this.pos.z);
    this.rig.play(clip, { loop: false, time: windup / (attack === 'shoot' ? 0.35 : 0.45) });
    if (attack === 'slam') {
      this.aimX = this.pos.x + Math.sin(this.facing) * 1.9; this.aimZ = this.pos.z + Math.cos(this.facing) * 1.9;
      w.danger({ kind: 'disc', x: this.aimX, z: this.aimZ, r: 2.9, time: windup }, DANGER);
    } else if (attack === 'lunge') w.danger({ kind: 'lane', x: this.pos.x, z: this.pos.z, angle: this.facing, length: 6.4, r: 0.9, time: windup }, DANGER);
    else if (attack === 'explode') w.danger({ kind: 'disc', x: this.pos.x, z: this.pos.z, r: 3.3, time: windup }, DANGER);
    else if (attack === 'summon') w.audio.play('summon');
  }

  private strike(w: World) {
    const p = w.player, { attack, element } = this.def;
    const d = this.distanceTo(p.pos.x, p.pos.z);
    switch (attack) {
      case 'swing':
        w.audio.play('swing');
        w.fx.slash(this.pos.x, this.pos.z, 2.6, this.facing, 2, 0xffb090, 0.2);
        if (d < this.def.range + p.radius + 0.4) { w.hurtPlayer(this.damage, element, this); this.onHit(w); }
        return this.recover(0.45);
      case 'slam':
        w.slamFx(this.aimX, this.aimZ, 2.9, 0xffa070, 0.2);
        if (Math.hypot(p.pos.x - this.aimX, p.pos.z - this.aimZ) < 2.9 + p.radius * 0.5) { w.hurtPlayer(this.damage, element, this); this.onHit(w); }
        return this.recover(0.8);
      case 'lunge': this.state = 'lunge'; this.t = 0.22; w.audio.play('dodge'); return;
      case 'shoot': {
        const angle = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z), orb = element !== 'phys';
        for (const off of this.elite ? [-0.22, 0, 0.22] : [0]) {
          w.shots.spawn({ x: this.pos.x, z: this.pos.z, angle: angle + off, speed: orb ? 10 : 17, radius: orb ? 0.42 : 0.25, life: 2.4, element, damage: this.damage, homing: orb ? 0.9 : 0, source: this });
        }
        w.audio.play(orb ? 'fire' : 'shoot');
        return this.recover(0.4);
      }
      case 'summon':
        if (w.aliveIn(this.room) < 9) for (const s of [-1, 1]) w.summon('shambler', this.pos.x + Math.cos(this.facing) * 2 * s, this.pos.z - Math.sin(this.facing) * 2 * s, this.room);
        w.shots.spawn({ x: this.pos.x, z: this.pos.z, angle: this.facing, speed: 9, radius: 0.42, life: 2.4, element, damage: 12 * w.scaling.damage, homing: 0.8, source: this });
        return this.recover(0.6);
      case 'explode':
        w.explosion(this.pos.x, this.pos.z, 3.3, element);
        if (d < 3.3 + p.radius * 0.5) w.hurtPlayer(this.damage, element, this);
        w.kill(this);
    }
  }

  private onHit(w: World) {
    if (this.elite === 'vampiric') { this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.12); w.fx.burst(this.pos.x, 1.5, this.pos.z, 0xff2f5f, { count: 12, gravity: 2 }); }
    if (this.elite === 'rimed') w.player.chill = 1.8;
  }

  /** Light foes flinch; heavies and foes mid-attack do not. */
  flinch() {
    if (this.state !== 'chase' || this.def.id === 'reaver' || this.elite) return;
    this.recover(0.3);
    this.cooldown = Math.min(this.cooldown, 0.5);
    this.rig.play('Hit_A', { loop: false, time: 0.4, fade: 0.05 });
  }

  onDeath(w: World) {
    this.rig.play('Death_C_Skeletons', { loop: false, time: 1.1, fade: 0.06 });
    w.fx.burst(this.pos.x, 1.2, this.pos.z, this.elite ? ELITES[this.elite].color : 0xd8cdb8, { count: this.elite ? 40 : 16, speed: 7, size: 0.45 });
    if (this.elite === 'molten') w.schedule(0.5, () => { w.explosion(this.pos.x, this.pos.z, 3, 'fire'); if (this.distanceTo(w.player.pos.x, w.player.pos.z) < 3.3) w.hurtPlayer(this.damage, 'fire', this); });
    if (this.elite === 'molten') w.danger({ kind: 'disc', x: this.pos.x, z: this.pos.z, r: 3, time: 0.5 }, ELEMENT_COLOR.fire);
  }
}
