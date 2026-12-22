import * as THREE from 'three';
import { SKILL_SLOTS, type SkillSlot } from '../data/classes';
import { ELEMENT_COLOR } from '../data/elements';
import { FLOORS } from '../data/floors';
import type { Boss } from '../entities/boss';
import { DODGE_CHARGES } from '../entities/player';
import { CAMERA_YAW } from '../render/stage';
import { MAX_LEVEL, xpForLevel } from '../systems/stats';
import type { World } from '../systems/world';
import { FLOOR, LAVA } from '../world/dungeon';
import { h, icon } from './dom';

export interface HudActions { press(p: SkillSlot | 'potion' | 'dodge' | 'interact'): void; fire(on: boolean): void; open(tab: 'gear' | 'talents' | 'pause'): void }
const NUMBERS = 44;
const MAP = 176;

export class Hud {
  readonly el: HTMLElement;
  private readonly hp = h('i'); private readonly hpText = h('b'); private readonly hpLag = h('em');
  private readonly xp = h('i'); private readonly level = h('span.level');
  private readonly pips = Array.from({ length: DODGE_CHARGES }, () => h('span.pip', h('i')));
  private readonly gold = h('span'); private readonly potions = h('u');
  private readonly slots = {} as Record<SkillSlot, { el: HTMLElement; sweep: HTMLElement; text: HTMLElement }>;
  private readonly title = h('h2'); private readonly goal = h('p');
  private readonly bless = h('p.bless');
  private readonly toasts = h('div.toasts');
  private readonly prompt = h('button.prompt', { hidden: true });
  private readonly bossBar = h('div.boss', { hidden: true }); private readonly bossHp = h('i'); private readonly bossName = h('strong'); private readonly bossTitle = h('span');
  private readonly map = h('canvas.map', { width: MAP * 2, height: MAP * 2 }) as HTMLCanvasElement;
  private readonly numbers: HTMLElement[] = [];
  private readonly points = h('button.points', { hidden: true });
  private cursor = 0;
  private mapTimer = 0;
  private boss: Boss | null = null;
  private readonly v = new THREE.Vector3();

  constructor(actions: HudActions) {
    const button = (cls: string, p: SkillSlot | 'potion' | 'dodge', key: string, ...kids: (Node | string)[]) =>
      h(`button.slot.${cls}`, { onpointerdown: (e: Event) => { e.preventDefault(); actions.press(p); }, 'aria-label': p }, ...kids, h('kbd', key));
    const skills = SKILL_SLOTS.map((s) => {
      const sweep = h('div.sweep'), text = h('span.cd'), el = button(s, s, s.toUpperCase(), h('div.art'), sweep, text);
      this.slots[s] = { el, sweep, text };
      return el;
    });
    const attack = h('button.slot.attack', { 'aria-label': 'attack', onpointerdown: (e: Event) => { e.preventDefault(); actions.fire(true); }, onpointerup: () => actions.fire(false), onpointercancel: () => actions.fire(false), onpointerleave: () => actions.fire(false) }, icon('sword', 34));
    this.prompt.addEventListener('pointerdown', (e) => { e.preventDefault(); actions.press('interact'); });
    this.points.addEventListener('click', () => actions.open('talents'));
    for (const b of [this.bossName, this.bossTitle]) this.bossBar.append(b);
    this.bossBar.append(h('div.bar', this.bossHp));
    this.el = h('div.hud', { hidden: true },
      h('header.where', this.title, this.goal, this.bless),
      h('div.corner', this.map, h('div.purse', icon('coin', 18), this.gold), h('nav',
        h('button', { onclick: () => actions.open('gear'), 'aria-label': 'Gear' }, icon('bag', 20), h('kbd', 'I')),
        h('button', { onclick: () => actions.open('talents'), 'aria-label': 'Talents' }, icon('star', 20), h('kbd', 'T')),
        h('button', { onclick: () => actions.open('pause'), 'aria-label': 'Menu' }, icon('menu', 20), h('kbd', 'Esc')))),
      this.bossBar, this.toasts, this.prompt,
      h('div.dock',
        button('potion', 'potion', '1', icon('potion', 28), this.potions),
        h('div.vitals', this.points, h('div.hp', this.hpLag, this.hp, this.hpText), h('div.under', this.level, h('div.xp', this.xp), h('div.pips', ...this.pips))),
        ...skills),
      button('roll', 'dodge', '', icon('dodge', 28)), attack);
    const layer = h('div.numbers');
    for (let i = 0; i < NUMBERS; i++) { const n = h('span'); this.numbers.push(n); layer.append(n); }
    this.el.prepend(layer);
  }

  bind(w: World) {
    this.boss = null;
    this.bossBar.hidden = true;
    this.toasts.replaceChildren();
    this.title.textContent = FLOORS[w.run.floor].name;
    this.el.style.setProperty('--accent', `#${w.floor.accent.toString(16).padStart(6, '0')}`);
    for (const s of SKILL_SLOTS) {
      const def = w.player.def.skills[s], art = this.slots[s].el.querySelector('.art')!;
      art.replaceChildren(icon(def.icon, 30));
      this.slots[s].el.title = `${def.name}: ${def.desc}`;
      this.slots[s].el.style.setProperty('--tone', `#${ELEMENT_COLOR[def.element].toString(16).padStart(6, '0')}`);
    }
  }

  update(w: World, dt: number) {
    const p = w.player, r = w.run;
    const ratio = Math.max(0, p.hp / p.stats.hp);
    this.hp.style.transform = `scaleX(${ratio})`;
    this.hpLag.style.transform = `scaleX(${ratio})`;
    set(this.hpText, `${Math.ceil(p.hp)} / ${Math.ceil(p.stats.hp)}`);
    this.xp.style.transform = `scaleX(${r.level >= MAX_LEVEL ? 1 : r.xp / xpForLevel(r.level)})`;
    set(this.level, `Level ${r.level}`);
    set(this.gold, String(r.gold));
    set(this.potions, String(r.potions));
    this.points.hidden = r.points === 0;
    set(this.points, `${r.points} talent point${r.points > 1 ? 's' : ''} to spend`);
    this.pips.forEach((el, i) => { (el.firstElementChild as HTMLElement).style.transform = `scaleX(${i < p.dodges ? 1 : i === p.dodges ? p.dodgeTimer / 1.5 : 0})`; });
    for (const s of SKILL_SLOTS) {
      const def = p.def.skills[s], cd = p.cooldowns[s], ui = this.slots[s], locked = r.level < def.unlock;
      ui.el.classList.toggle('locked', locked);
      ui.el.classList.toggle('ready', !locked && cd <= 0);
      ui.el.classList.toggle('cooling', cd > 0);
      ui.sweep.style.setProperty('--left', String(cd / p.maxCooldowns[s]));
      set(ui.text, locked ? `Lv ${def.unlock}` : cd > 0 ? (cd < 1 ? cd.toFixed(1) : String(Math.ceil(cd))) : '');
    }
    const left = w.mobs.filter((m) => !m.dead && !m.isBoss).length;
    set(this.goal, w.boss.dead ? (w.isLast ? 'Take back the Ember' : 'Find the way down') : `Find and defeat ${w.boss.name}. ${left} foe${left === 1 ? '' : 's'} left`);
    set(this.bless, p.blessing ? `Blessing of ${p.blessing.name}` : '');
    this.prompt.hidden = !w.target;
    if (w.target) set(this.prompt, w.target.label);
    if (this.boss) this.bossHp.style.transform = `scaleX(${Math.max(0, this.boss.hp / this.boss.maxHp)})`;
    if ((this.mapTimer -= dt) <= 0) { this.mapTimer = 0.1; this.drawMap(w); }
  }

  showBoss(b: Boss) {
    this.boss = b;
    this.bossName.textContent = b.name;
    this.bossTitle.textContent = b.def.title;
    this.bossBar.style.setProperty('--phases', String(b.def.phases.length));
    this.bossBar.hidden = false;
  }
  hideBoss() { this.boss = null; this.bossBar.hidden = true; }

  toast(text: string, tone = 'plain', color?: string) {
    const t = h(`div.toast.${tone}`, { style: color ? `color:${color}` : undefined }, text);
    this.toasts.prepend(t);
    while (this.toasts.children.length > 5) this.toasts.lastElementChild!.remove();
    setTimeout(() => t.remove(), 3400);
  }

  number(camera: THREE.Camera, x: number, y: number, z: number, text: string, style: string) {
    this.v.set(x + (Math.random() - 0.5) * 0.9, y + 0.3, z).project(camera);
    if (Math.abs(this.v.x) > 1.1 || Math.abs(this.v.y) > 1.1) return;
    const n = this.numbers[this.cursor];
    this.cursor = (this.cursor + 1) % NUMBERS;
    n.textContent = text;
    n.className = '';
    n.style.left = `${(this.v.x * 0.5 + 0.5) * 100}%`;
    n.style.top = `${(-this.v.y * 0.5 + 0.5) * 100}%`;
    // Alternate between two identical animations so the browser restarts it without a forced reflow.
    n.className = `${style} ${n.dataset.flip === '1' ? 'pop-a' : 'pop-b'}`;
    n.dataset.flip = n.dataset.flip === '1' ? '0' : '1';
  }

  private drawMap(w: World) {
    const c = this.map.getContext('2d')!, d = w.dungeon, S = MAP * 2, k = 15, p = w.player.pos;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, S, S);
    c.translate(S / 2, S / 2);
    c.rotate(CAMERA_YAW);
    c.translate((-p.x / 4) * k, (-p.z / 4) * k);
    for (let z = 0; z < d.size; z++) for (let x = 0; x < d.size; x++) {
      const i = z * d.size + x;
      if (!w.seen[i]) continue;
      const cell = d.cells[i];
      c.fillStyle = cell === LAVA ? '#b8431a' : cell === FLOOR ? (d.roomAt[i] === 1 ? '#6b4a45' : '#5b5148') : '#0000';
      c.fillRect((x - 0.5) * k, (z - 0.5) * k, k + 0.6, k + 0.6);
    }
    const dot = (x: number, z: number, color: string, r: number) => { c.fillStyle = color; c.beginPath(); c.arc((x / 4) * k, (z / 4) * k, r, 0, 7); c.fill(); };
    const known = (x: number, z: number) => w.seen[w.nav.cellIndex(x, z)];
    d.chests.forEach((q, i) => { if (known(q.x, q.z) && !w.view.chests[i].opened) dot(q.x, q.z, '#ffd257', 6); });
    d.shrines.forEach((q, i) => { if (known(q.x, q.z) && w.view.shrineOrbs[i].visible) dot(q.x, q.z, '#8fe0ff', 6); });
    dot(d.merchant.x, d.merchant.z, '#8ee08a', 6);
    for (const m of w.mobs) if (!m.dead && known(m.pos.x, m.pos.z)) dot(m.pos.x, m.pos.z, m.isBoss ? '#ff4a36' : '#d9604c', m.isBoss ? 9 : 4);
    if (w.view.portalOpen) dot(d.exit.x, d.exit.z, '#ffffff', 9);
    c.save();
    c.translate((p.x / 4) * k, (p.z / 4) * k);
    c.rotate(-w.player.facing);
    c.fillStyle = '#fff3dc';
    c.beginPath(); c.moveTo(0, 12); c.lineTo(8, -8); c.lineTo(0, -4); c.lineTo(-8, -8); c.fill();
    c.restore();
  }
}
function set(el: HTMLElement, text: string) { if (el.textContent !== text) el.textContent = text; }
