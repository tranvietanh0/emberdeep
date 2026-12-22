import { loadAssets, type Assets } from './core/assets';
import { Audio } from './core/audio';
import { Input } from './core/input';
import { damp } from './core/rng';
import { CLASSES, CLASS_IDS, type ClassId } from './data/classes';
import { FLOORS } from './data/floors';
import { Autopilot } from './dev/autopilot';
import { Rig } from './entities/rig';
import { Fx } from './render/fx';
import { HealthBars } from './render/healthBars';
import { Stage } from './render/stage';
import { clearSave, loadRun, newRun, saveRun, type RunState } from './systems/run';
import { World, type WorldEvents } from './systems/world';
import { h } from './ui/dom';
import { Hud } from './ui/hud';
import { Panel } from './ui/panel';
import { Screens, type Settings } from './ui/screens';
import { LevelView } from './world/levelView';
import { generateDungeon } from './world/dungeon';

const STEP = 1 / 60;
const SETTINGS_KEY = 'emberdeep.settings.v1';
const DEFAULTS: Settings = { quality: 'high', sfx: 0.7, music: 0.5, shake: true };
type Mode = 'loading' | 'title' | 'play' | 'pause' | 'over';

/** Hero line-up shown behind the title menu. */
interface Lobby { view: LevelView; rigs: Map<ClassId, Rig>; x: number; z: number }

export class App {
  readonly stage: Stage;
  readonly audio = new Audio();
  world: World | null = null;
  run: RunState | null = null;
  mode: Mode = 'loading';
  private assets!: Assets;
  private readonly fx: Fx;
  private readonly bars: HealthBars;
  private readonly input: Input;
  private readonly hud: Hud;
  private readonly panel: Panel;
  private readonly screens = new Screens();
  private readonly fade = h('div.fade');
  private lobby: Lobby | null = null;
  private pilot: Autopilot | null = null;
  private selected: ClassId = 'knight';
  private hard = false;
  private settings: Settings;
  private last = 0;
  private backlog = 0;
  private clock = 0;
  private readonly params = new URLSearchParams(location.search);
  private readonly auto = CLASS_IDS.find((c) => c === this.params.get('autoplay')) ?? null;
  private readonly speed = Math.max(1, Math.min(20, Number(this.params.get('speed')) || 1));

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.stage = new Stage(canvas);
    this.fx = new Fx(this.stage.scene);
    this.bars = new HealthBars(this.stage.scene);
    const knob = h('div.stick', { hidden: true }, h('i'));
    this.input = new Input(canvas, knob);
    this.hud = new Hud({
      press: (p) => this.input.press(p), fire: (on) => this.input.setFiring(on),
      open: (tab) => (tab === 'pause' ? this.pause() : this.openPanel(tab, false)),
    });
    this.panel = new Panel(() => this.closePanel());
    ui.append(knob, this.hud.el, this.panel.el, this.screens.el, this.fade);
    this.settings = this.readSettings();
    this.applySettings();
    this.input.onMenu = (code) => this.onKey(code);
    for (const e of ['pointerdown', 'keydown'] as const) addEventListener(e, () => this.audio.unlock());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'play' && !this.auto) this.pause(); });
  }

  async boot() {
    this.screens.loading(0);
    this.assets = await loadAssets((r) => this.screens.loading(r));
    if (this.auto) this.begin(newRun(this.auto, this.params.has('hard'), Number(this.params.get('seed')) || 1));
    else this.title();
    requestAnimationFrame((t) => { this.last = t; this.frame(t); });
  }

  // ---- settings ----

  private readSettings(): Settings {
    try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') }; } catch { return { ...DEFAULTS }; }
  }
  private applySettings() {
    const s = this.settings;
    this.audio.sfxVolume = s.sfx;
    this.audio.musicVolume = s.music;
    this.audio.applyVolumes();
    this.stage.shakeEnabled = s.shake;
    this.stage.setQuality(s.quality);
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* storage blocked: settings last for this visit */ }
  }

  // ---- title ----

  private title() {
    this.endWorld();
    this.mode = 'title';
    this.hud.el.hidden = true;
    this.audio.setMusic(FLOORS[0].music);
    if (!this.lobby) this.lobby = this.buildLobby();
    this.renderTitle();
  }

  private buildLobby(): Lobby {
    const floor = FLOORS[0], d = generateDungeon(floor, 21, false), view = new LevelView(this.assets, d, floor, 21, false);
    const { x, z } = d.start, rigs = new Map<ClassId, Rig>();
    CLASS_IDS.forEach((id, i) => {
      const c = CLASSES[id], rig = new Rig(this.assets, c.model, 1.15), off = (i - 1.5) * 2.5;
      rig.setGear(c.handheld, c.gear);
      rig.play(c.idle);
      rig.root.position.set(x + off * 0.707, 0, z - off * 0.707);
      rig.root.rotation.y = Math.PI / 4 - off * 0.05;
      view.root.add(rig.root);
      rigs.set(id, rig);
    });
    this.stage.applyFloor(floor);
    this.stage.scene.add(view.root);
    return { view, rigs, x, z };
  }

  private renderTitle() {
    const save = loadRun();
    this.screens.title({
      selected: this.selected, save, hard: this.hard,
      pick: (c) => { this.selected = c; this.audio.play('click'); this.lobby?.rigs.get(c)?.play('Cheer', { loop: false }); this.renderTitle(); },
      setHard: (v) => { this.hard = v; },
      start: () => this.begin(newRun(this.selected, this.hard)),
      resume: () => { if (save) this.begin(save); },
      options: () => this.screens.pause(this.settings, { change: () => this.applySettings(), close: () => this.renderTitle() }),
    });
  }

  private lobbyFrame(dt: number) {
    const l = this.lobby!, t = this.clock, cam = this.stage.camera, narrow = innerWidth < innerHeight;
    for (const [id, rig] of l.rigs) {
      const i = CLASS_IDS.indexOf(id), off = (i - 1.5) * 2.5, step = id === this.selected ? 1.5 : 0, p = rig.root.position;
      p.x += (l.x + off * 0.707 + step * 0.707 - p.x) * damp(6, dt);
      p.z += (l.z - off * 0.707 + step * 0.707 - p.z) * damp(6, dt);
      rig.update(dt);
    }
    const far = narrow ? 13 : 9.6, sway = Math.sin(t * 0.22) * 0.5;
    cam.position.set(l.x + far + sway, 3.7 + Math.sin(t * 0.31) * 0.12, l.z + far - sway);
    cam.lookAt(l.x, narrow ? 0.4 : 0.55, l.z);
    this.stage.lightAt(l.x + 1.6, l.z + 1.6);
    l.view.update(dt, l.x, l.z, this.fx);
    this.fx.update(dt);
  }

  // ---- run flow ----

  private begin(run: RunState) {
    this.run = run;
    this.audio.play('portal');
    this.enterFloor();
  }

  private enterFloor() {
    const run = this.run!;
    saveRun(run);
    this.mode = 'loading';
    this.fade.classList.add('on');
    setTimeout(() => {
      this.dropLobby();
      this.endWorld();
      this.world = new World(this.assets, this.stage, this.fx, this.audio, run, this.events());
      this.stage.renderer.compile(this.stage.scene, this.stage.camera);
      this.pilot = this.auto ? new Autopilot(this.world, Number(this.params.get('care') ?? 1)) : null;
      this.hud.bind(this.world);
      this.hud.el.hidden = false;
      this.audio.setMusic(FLOORS[run.floor].music);
      this.screens.floorCard(run.floor, run.cycle);
      this.fade.classList.remove('on');
      this.input.release();
      this.mode = 'play';
      setTimeout(() => { if (this.mode === 'play') this.screens.hide(); }, 3300);
    }, this.auto ? 0 : 420);
  }

  private events(): WorldEvents {
    return {
      toast: (t, tone, color) => this.hud.toast(t, tone, color),
      number: (x, y, z, text, style) => this.hud.number(this.stage.camera, x, y, z, text, style),
      bossStart: (b) => this.hud.showBoss(b),
      bossEnd: () => this.hud.hideBoss(),
      levelUp: (l) => this.hud.toast(`Level ${l}. You have a talent point`, 'good'),
      looted: () => {},
      openShop: () => this.openPanel('trade', true),
      descend: () => { this.run!.floor++; this.after(700, () => this.enterFloor()); },
      died: () => this.after(1700, () => this.died()),
      won: () => this.after(2600, () => this.won()),
    };
  }

  /** The autopilot runs faster than real time, so it must not wait on wall-clock delays. */
  private after(ms: number, fn: () => void) { setTimeout(fn, this.auto ? 0 : ms); }

  private died() {
    const run = this.run!, lost = Math.round(run.gold * 0.15);
    run.gold -= lost;
    run.potions = Math.max(run.potions, 3);
    saveRun(run);
    if (this.auto) { this.enterFloor(); return; }
    this.mode = 'over';
    this.screens.death(run, lost, { retry: () => this.enterFloor(), quit: () => this.title() });
  }

  private won() {
    const run = this.run!;
    this.mode = 'over';
    // Bank the finished run as the start of the next cycle, so closing the tab here loses nothing.
    const next: RunState = { ...run, floor: 0, cycle: run.cycle + 1, potions: 5, seed: run.seed + 1 };
    saveRun(next);
    this.hud.el.hidden = true;
    this.screens.victory(run, { again: () => this.begin(next), quit: () => this.title() });
  }

  private endWorld() { this.world?.dispose(); this.bars.update([], this.stage.camera); this.world = null; this.pilot = null; }
  private dropLobby() {
    if (!this.lobby) return;
    this.lobby.rigs.forEach((r) => r.dispose());
    this.lobby.view.dispose();
    this.lobby = null;
    this.fx.clear();
  }

  // ---- menus ----

  private onKey(code: string) {
    if (this.panel.open) { if (['Escape', 'KeyI', 'KeyT', 'Tab', 'KeyF'].includes(code)) this.closePanel(); return; }
    if (this.mode === 'pause' && code === 'Escape') { this.resume(); return; }
    if (this.mode !== 'play') return;
    if (code === 'Escape') this.pause();
    if (code === 'KeyI' || code === 'Tab') this.openPanel('gear', false);
    if (code === 'KeyT') this.openPanel('talents', false);
  }
  private openPanel(tab: 'gear' | 'talents' | 'trade', merchant: boolean) {
    if (!this.world || this.mode !== 'play' || this.world.player.dead) return;
    this.audio.play('click');
    this.mode = 'pause';
    this.input.release();
    this.panel.show(this.world, tab, merchant || this.world.target?.kind === 'merchant');
  }
  private closePanel() { this.panel.hide(); this.audio.play('click'); this.input.release(); this.mode = 'play'; }
  private pause() {
    if (this.mode !== 'play' || this.panel.open) return;
    this.mode = 'pause';
    this.input.release();
    this.screens.pause(this.settings, { change: () => this.applySettings(), close: () => this.resume(), quit: () => { saveRun(this.run!); this.title(); } });
  }
  private resume() { this.screens.hide(); this.mode = 'play'; this.input.release(); }

  // ---- loop ----

  /** Advances the simulation without drawing. The autopilot tests use this to play a full game in seconds. */
  simulate(seconds: number) {
    const w = this.world;
    if (!w) return;
    for (let t = 0; t < seconds && this.world === w && !w.finished; t += STEP) w.update(STEP, this.pilot ? this.pilot.think(STEP) : this.input.read(w, this.stage));
  }

  private frame(now: number) {
    requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.clock += dt;
    if (this.lobby) this.lobbyFrame(dt);
    const w = this.world;
    if (w) {
      if (this.mode === 'play' || this.mode === 'over') {
        this.backlog = Math.min(0.1 * this.speed, this.backlog + dt * this.speed);
        while (this.backlog >= STEP) { this.backlog -= STEP; w.update(STEP, this.pilot ? this.pilot.think(STEP) : this.input.read(w, this.stage)); }
      }
      const p = w.player, lead = this.input.lead;
      this.stage.follow(p.pos.x, p.pos.z, (lead.x - lead.y) * 1.3, (-lead.x - lead.y) * 1.3, dt);
      this.bars.update(w.mobs, this.stage.camera);
      this.stage.setLowHealth(p.dead ? 0 : Math.max(0, 1 - p.hp / (p.stats.hp * 0.32)));
      this.audio.setHeat(w.heat);
      this.hud.update(w, dt);
    }
    this.audio.update();
    this.stage.render(dt);
  }

  /** Counters for the performance and leak checks. */
  get info() { const i = this.stage.renderer.info; return { geometries: i.memory.geometries, textures: i.memory.textures, sceneChildren: this.stage.scene.children.length }; }
  resetSave() { clearSave(); }
}
