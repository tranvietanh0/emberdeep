import { CLASSES, CLASS_IDS, SKILL_SLOTS, type ClassId } from '../data/classes';
import { FLOORS } from '../data/floors';
import type { RunState } from '../systems/run';
import type { Quality } from '../render/stage';
import { h, icon } from './dom';

export interface Settings { quality: Quality; sfx: number; music: number; shake: boolean }

const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const CONTROLS: [string, string][] = [['W A S D', 'Move'], ['Left mouse', 'Attack toward the cursor'], ['Space', 'Dodge roll, passes through attacks'], ['Q  E  R', 'Skills'], ['1', 'Drink a potion'], ['F', 'Interact'], ['I', 'Gear'], ['T', 'Talents'], ['Esc', 'Menu']];
const controls = () => h('dl.controls', ...CONTROLS.flatMap(([k, v]) => [h('dt', k), h('dd', v)]));

/** Full-screen menus. Each `show` call replaces the current one. */
export class Screens {
  readonly el = h('div.screens', { hidden: true });
  private show(cls: string, ...kids: (Node | null)[]) { this.el.className = `screens ${cls}`; this.el.replaceChildren(...kids.filter((k): k is Node => !!k)); this.el.hidden = false; }
  hide() { this.el.hidden = true; }

  loading(ratio: number) {
    if (!this.el.classList.contains('loading')) this.show('loading', h('h1', 'Emberdeep'), h('div.bar', h('i')));
    this.el.querySelector<HTMLElement>('.bar i')!.style.transform = `scaleX(${ratio})`;
  }

  title(o: { selected: ClassId; save: RunState | null; hard: boolean; pick(c: ClassId): void; setHard(v: boolean): void; start(): void; resume(): void; options(): void }) {
    const c = CLASSES[o.selected];
    this.show('title',
      h('div.brand', h('h1', 'Emberdeep'), h('p', 'Five floors down, a dead king is keeping your fire. Go and get it.'),
        o.save ? h('button.primary', { onclick: o.resume }, `Continue: ${CLASSES[o.save.cls].name}, level ${o.save.level}, floor ${o.save.floor + 1}`) : null),
      h('div.choose',
        h('div.classes', { role: 'radiogroup', 'aria-label': 'Hero' }, ...CLASS_IDS.map((id) => h('button', { role: 'radio', 'aria-checked': String(id === o.selected), onclick: () => o.pick(id) }, h('strong', CLASSES[id].name), h('span', CLASSES[id].role)))),
        h('div.about', h('p', c.blurb), h('ul', ...SKILL_SLOTS.map((s) => h('li', icon(c.skills[s].icon, 22), h('div', h('strong', c.skills[s].name), h('span', c.skills[s].desc)))))),
        h('div.go', h('button.primary.big', { onclick: o.start }, o.save ? 'New descent' : 'Descend'),
          h('label', h('input', { type: 'checkbox', checked: o.hard, onchange: (e: Event) => o.setHard((e.target as HTMLInputElement).checked) }), 'Hard mode'),
          h('button.quiet', { onclick: o.options }, 'Settings and controls'))));
  }

  floorCard(floor: number, cycle: number) {
    const f = FLOORS[floor];
    this.show('card', h('div', h('span', `Floor ${floor + 1} of ${FLOORS.length}${cycle ? `, cycle ${cycle + 1}` : ''}`), h('h1', f.name), h('p', f.intro)));
  }

  pause(s: Settings, o: { change(s: Settings): void; close(): void; quit?: () => void }) {
    const range = (label: string, key: 'sfx' | 'music') => h('label.row', h('span', label), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s[key], oninput: (e: Event) => { s[key] = Number((e.target as HTMLInputElement).value); o.change(s); } }));
    this.show('pause', h('div.box', h('h2', o.quit ? 'Paused' : 'Settings and controls'),
      h('div.cols', h('div', h('h3', 'Settings'), range('Effects', 'sfx'), range('Music', 'music'),
        h('div.row', h('span', 'Graphics'), h('div.seg', ...(['low', 'medium', 'high'] as Quality[]).map((q) => h('button', { 'aria-pressed': String(s.quality === q), onclick: () => { s.quality = q; o.change(s); this.pause(s, o); } }, q[0].toUpperCase() + q.slice(1))))),
        h('label.row', h('span', 'Screen shake'), h('input', { type: 'checkbox', checked: s.shake, onchange: (e: Event) => { s.shake = (e.target as HTMLInputElement).checked; o.change(s); } }))),
      h('div', h('h3', 'Controls'), controls())),
      h('div.actions', h('button.primary', { onclick: o.close }, o.quit ? 'Resume' : 'Back'), o.quit ? h('button', { onclick: o.quit }, 'Save and quit to title') : null)));
  }

  death(run: RunState, lost: number, o: { retry(): void; quit(): void }) {
    this.show('death', h('div', h('h1', 'The dark takes you'), h('p', `You wake at the top of ${FLOORS[run.floor].name}. ${lost ? `${lost} gold is gone, the` : 'The'} rest is still yours.`),
      h('div.actions', h('button.primary.big', { onclick: o.retry }, 'Get up'), h('button', { onclick: o.quit }, 'Quit to title'))));
  }

  victory(run: RunState, o: { again(): void; quit(): void }) {
    const s = run.stats, rows: [string, string][] = [['Time', time(s.time)], ['Foes slain', String(s.kills)], ['Elites slain', String(s.elites)], ['Damage dealt', Math.round(s.damage).toLocaleString('en')], ['Biggest hit', s.bestHit.toLocaleString('en')], ['Gold found', s.gold.toLocaleString('en')], ['Deaths', String(s.deaths)]];
    this.show('victory', h('div', h('h1', 'The Ember is yours'), h('p', 'The torches upstairs catch one by one. Somewhere below, something counts its crowns and finds one missing.'),
      h('dl', ...rows.flatMap(([k, v]) => [h('dt', k), h('dd', v)])),
      h('div.actions', h('button.primary.big', { onclick: o.again }, 'Descend again, stronger foes'), h('button', { onclick: o.quit }, 'Return to title'))));
  }
}
