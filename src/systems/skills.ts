import type { Intent } from '../core/intent';
import type { SkillDef, SkillSlot } from '../data/classes';
import { ELEMENT_COLOR } from '../data/elements';
import type { Player } from '../entities/player';
import type { World } from './world';

const TWO_HANDED_WINDUP = 0.42;

export function basicAttack(w: World, p: Player, i: Intent) {
  const b = p.def.basic, dur = b.time / p.haste;
  const clip = b.combo[p.combo++ % b.combo.length];
  const finisher = b.combo.length > 1 && p.combo % b.combo.length === 0;
  p.faceTo(i.aimX, i.aimZ);
  const angle = p.facing;
  p.rig.play(clip, { loop: false, time: dur * 1.45, fade: 0.06 });
  const land = b.kind === 'melee'
    ? () => {
      const arc = b.arc ?? 2, range = b.range ?? 3;
      w.audio.play('swing');
      w.fx.slash(p.pos.x, p.pos.z, range, angle, arc + 0.4, finisher ? 0xffc46a : 0xfff0d8, 0.26, p.combo % 2 === 0);
      w.strikeCone(p.pos.x, p.pos.z, angle, arc, range, b.mult * (finisher ? 1.35 : 1), b.element, { knock: finisher ? 9 : 5 });
    }
    : () => {
      w.audio.play(b.element === 'phys' ? 'shoot' : 'fire');
      w.shots.spawn({ x: p.pos.x, z: p.pos.z, angle, speed: b.element === 'phys' ? 30 : 21, radius: b.element === 'phys' ? 0.3 : 0.4, life: (b.range ?? 18) / 24, element: b.element, damage: b.mult, friendly: true, splash: b.radius });
    };
  p.start({
    kind: 'attack', dur, move: b.kind === 'melee' ? 0.5 : 0.62, marks: [{ at: dur * (b.kind === 'melee' ? TWO_HANDED_WINDUP : 0.22), run: land }],
    vx: b.kind === 'melee' ? Math.sin(angle) * 1.6 : 0, vz: b.kind === 'melee' ? Math.cos(angle) * 1.6 : 0,
  });
}

export function castSkill(w: World, p: Player, slot: SkillSlot, i: Intent) {
  const s = p.def.skills[slot];
  if (p.run.level < s.unlock || p.cooldowns[slot] > 0) { if (p.cooldowns[slot] > 0.25) w.audio.play('deny'); return; }
  const rank = p.mastery(slot), mult = s.mult * (1 + rank * 0.2);
  const cd = s.cooldown * (1 - rank * 0.08) * (1 - p.stats.cdr / 100);
  const echoed = p.hasPower('echo') && Math.random() < 0.25;
  p.maxCooldowns[slot] = cd;
  p.cooldowns[slot] = echoed ? 0.4 : cd;
  if (echoed) w.events.toast('Echo: no cooldown', 'good');
  p.faceTo(i.aimX, i.aimZ);
  const reach = Math.min(s.range ?? 12, Math.hypot(i.aimX - p.pos.x, i.aimZ - p.pos.z));
  KINDS[s.kind]?.(w, p, s, mult, p.pos.x + Math.sin(p.facing) * reach, p.pos.z + Math.cos(p.facing) * reach);
}

type Cast = (w: World, p: Player, s: SkillDef, mult: number, tx: number, tz: number) => void;

const KINDS: Partial<Record<SkillDef['kind'], Cast>> = {
  rush(w, p, s, mult) {
    const speed = s.range! / s.time, angle = p.facing, hit = new Set<unknown>();
    p.rig.play(s.clip, { loop: false, time: s.time * 2.2, fade: 0.05 });
    w.audio.play('dodge');
    const sweep = () => {
      w.fx.burst(p.pos.x, 0.8, p.pos.z, ELEMENT_COLOR.holy, { count: 8, speed: 3, size: 0.6 });
      for (const m of w.near(p.pos.x, p.pos.z, s.radius!)) if (!hit.has(m)) {
        hit.add(m);
        w.strike(m, mult, s.element, { knock: 13, fromX: p.pos.x - Math.sin(angle), fromZ: p.pos.z - Math.cos(angle), stun: s.duration });
        w.stage.shake(0.18);
      }
      w.breakAt(p.pos.x, p.pos.z, s.radius!);
    };
    p.start({ kind: 'skill', dur: s.time, move: 0, invulnerable: true, vx: Math.sin(angle) * speed, vz: Math.cos(angle) * speed, marks: [0.05, 0.12, 0.19, 0.26, 0.33].map((at) => ({ at, run: sweep })) });
  },

  whirl(w, p, s, mult) {
    p.rig.play(s.clip, { time: 0.45, fade: 0.08 });
    const tick = s.time / s.count!;
    p.start({
      kind: 'skill', dur: s.time, move: 0.85, full: true, marks: Array.from({ length: s.count! }, (_, n) => ({
        at: tick * (n + 0.4), run: () => {
          w.audio.play('swing');
          w.fx.slash(p.pos.x, p.pos.z, s.radius!, n * 1.7, 6, 0xffe2b0, 0.3);
          w.strikeArea(p.pos.x, p.pos.z, s.radius!, mult, s.element, { knock: 3 });
        },
      })),
    });
  },

  nova(w, p, s, mult) {
    p.rig.play(s.clip, { loop: false, time: s.time * 1.8 });
    p.start({
      kind: 'skill', dur: s.time, move: 0, full: true, marks: [{
        at: s.time * 0.55, run: () => {
          const color = ELEMENT_COLOR[s.element];
          w.audio.play(s.element === 'frost' ? 'frost' : 'holy');
          w.fx.wave(p.pos.x, p.pos.z, s.radius! * 1.1, color, 0.6);
          w.fx.wave(p.pos.x, p.pos.z, s.radius! * 0.7, color, 0.8);
          w.fx.flash(p.pos.x, 3, p.pos.z, color, 220, 0.6);
          for (let a = 0; a < 48; a++) { const t = (a / 48) * 6.283; w.fx.spawn(p.pos.x, 0.5, p.pos.z, Math.sin(t) * s.radius! * 2.4, 1 + Math.random() * 3, Math.cos(t) * s.radius! * 2.4, color, 0.8, 0.7, -4, 2.2); }
          w.stage.shake(0.35);
          w.strikeArea(p.pos.x, p.pos.z, s.radius!, mult, s.element, { knock: 7, stun: s.duration, freeze: s.element === 'frost' });
          if (s.heal) w.healPlayer(p.stats.hp * s.heal);
        },
      }],
    });
  },

  leap(w, p, s, mult, tx, tz) {
    p.rig.play(s.clip, { loop: false, time: s.time * 1.35 });
    w.audio.play('dodge');
    const dur = s.time;
    p.start({
      kind: 'skill', dur, move: 0, arc: 4.2, full: true, invulnerable: true, vx: (tx - p.pos.x) / dur, vz: (tz - p.pos.z) / dur, marks: [{
        at: dur * 0.96, run: () => { w.slamFx(p.pos.x, p.pos.z, s.radius!, 0xffa24a, 0.6); w.strikeArea(p.pos.x, p.pos.z, s.radius!, mult, s.element, { knock: 11, stun: s.duration }); },
      }],
    });
  },

  buff(w, p, s) {
    p.rig.play(s.clip, { loop: false, time: s.time * 1.3 });
    p.rage = s.duration!;
    w.audio.play('roar');
    w.fx.wave(p.pos.x, p.pos.z, 5, ELEMENT_COLOR.fire, 0.6);
    w.fx.burst(p.pos.x, 1.4, p.pos.z, 0xff3a1a, { count: 50, speed: 8, size: 0.7, gravity: 3 });
    p.start({ kind: 'skill', dur: s.time, move: 0.4, marks: [] });
  },

  fan(w, p, s, mult) {
    p.rig.play(s.clip, { loop: false, time: s.time * 1.4, fade: 0.05 });
    const angle = p.facing;
    p.start({
      kind: 'skill', dur: s.time, move: 0.3, marks: [{
        at: 0.1, run: () => {
          w.audio.play('shoot');
          w.stage.shake(0.12);
          for (let n = 0; n < s.count!; n++) w.shots.spawn({ x: p.pos.x, z: p.pos.z, angle: angle + (n - (s.count! - 1) / 2) * 0.13, speed: 27, radius: 0.32, life: s.range! / 27, element: s.element, damage: mult, friendly: true, pierce: 4 });
        },
      }],
    });
  },

  blink(w, p, s, mult, tx, tz) {
    const x = p.pos.x, z = p.pos.z, color = ELEMENT_COLOR[s.element];
    w.audio.play('dodge');
    w.fx.burst(x, 1, z, color, { count: 50, speed: 7, size: 0.8, gravity: 0, life: 0.8 });
    w.nav.move(p.pos, tx - x, tz - z, p.radius, false);
    w.fx.burst(p.pos.x, 1, p.pos.z, color, { count: 24, speed: 4, size: 0.5, gravity: 0 });
    p.invulnerable = 0.45;
    p.rig.play(s.clip, { loop: false, time: 0.4 });
    w.schedule(0.18, () => { w.explosion(x, z, s.radius!, s.element, 0.2); w.strikeArea(x, z, s.radius!, mult, s.element, { knock: 5 }); });
    p.start({ kind: 'skill', dur: s.time, move: 0.5, marks: [] });
  },

  rain(w, p, s, mult, tx, tz) {
    p.rig.play(s.clip, { loop: false, time: s.time * 1.6 });
    const color = ELEMENT_COLOR[s.element];
    w.fx.wave(tx, tz, s.radius!, color, 0.7);
    for (let n = 0; n < s.count!; n++) w.schedule(0.35 + (n / s.count!) * s.duration!, () => {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * s.radius! * 0.8, x = tx + Math.cos(a) * r, z = tz + Math.sin(a) * r;
      w.fx.lightning(x + 1.5, 11, z - 1.5, x, 0.1, z, color);
      w.fx.wave(x, z, 2.4, color, 0.35);
      w.fx.flash(x, 2, z, color, 70, 0.18);
      w.audio.play('storm');
      w.strikeArea(x, z, 2.9, mult, s.element, { knock: 2 });
    });
    p.start({ kind: 'skill', dur: s.time, move: 0.3, marks: [] });
  },

  chain(w, p, s, mult) {
    p.rig.play(s.clip, { loop: false, time: s.time * 1.8, fade: 0.05 });
    const angle = p.facing;
    p.start({
      kind: 'skill', dur: s.time, move: 0.3, marks: [{
        at: s.time * 0.35, run: () => {
          w.audio.play('storm');
          const color = ELEMENT_COLOR.storm;
          let x = p.pos.x + Math.sin(angle), z = p.pos.z + Math.cos(angle), y = 1.8;
          const seen = new Set<unknown>();
          for (let n = 0; n < s.count!; n++) {
            const list = w.near(x, z, n ? 7.5 : s.range!).filter((m) => !seen.has(m));
            const score = (m: (typeof list)[number]) => m.distanceTo(x, z) + (n ? 0 : Math.abs(Math.sin((Math.atan2(m.pos.x - x, m.pos.z - z) - angle) / 2)) * 14);
            const m = list.sort((a, b) => score(a) - score(b))[0];
            if (!m) break;
            seen.add(m);
            w.fx.lightning(x, y, z, m.pos.x, 1.3, m.pos.z, color);
            w.fx.flash(m.pos.x, 2, m.pos.z, color, 80, 0.2);
            x = m.pos.x; z = m.pos.z; y = 1.3;
            w.strike(m, mult * Math.pow(0.92, n), s.element, { stun: 0.35 });
          }
          if (!seen.size) w.fx.lightning(x, y, z, x + Math.sin(angle) * 9, 1, z + Math.cos(angle) * 9, color);
        },
      }],
    });
  },

  meteor(w, p, s, mult, tx, tz) {
    p.rig.play(s.clip, { loop: false, time: s.time * 1.7 });
    const color = ELEMENT_COLOR.fire, fall = s.duration!;
    w.fx.warnDisc(tx, tz, s.radius!, fall, color);
    for (let n = 0; n < 16; n++) w.schedule((n / 16) * fall, () => {
      const k = 1 - n / 16;
      w.fx.burst(tx + 5 * k, 17 * k, tz - 5 * k, color, { count: 9, speed: 2.5, size: 1.9, life: 0.4, gravity: 0, spread: 1 });
    });
    w.schedule(fall, () => {
      w.explosion(tx, tz, s.radius!, 'fire', 0.85);
      w.strikeArea(tx, tz, s.radius!, mult, s.element, { knock: 13, stun: 0.6 });
    });
    p.start({ kind: 'skill', dur: s.time, move: 0.15, marks: [] });
  },
};
