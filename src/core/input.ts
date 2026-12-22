import * as THREE from 'three';
import { CAMERA_YAW, type Stage } from '../render/stage';
import type { World } from '../systems/world';
import type { SkillSlot } from '../data/classes';
import { idleIntent, type Intent } from './intent';

type Press = 'dodge' | 'potion' | 'interact' | SkillSlot;
const BUFFER = 0.22;
const KEYS: Record<string, Press> = { Space: 'dodge', KeyQ: 'q', KeyE: 'e', KeyR: 'r', Digit1: 'potion', KeyH: 'potion', KeyF: 'interact' };

/** Turns keyboard, mouse and touch into an Intent. */
export class Input {
  private readonly held = new Set<string>();
  private readonly pressed = new Map<Press, number>();
  private readonly mouse = new THREE.Vector2(0, 0);
  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1);
  private readonly hit = new THREE.Vector3();
  private firing = false;
  private stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  touch = matchMedia('(pointer: coarse)').matches;
  onMenu: (key: string) => void = () => {};

  constructor(private readonly canvas: HTMLCanvasElement, private readonly knob: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      this.held.add(e.code);
      if (KEYS[e.code]) this.press(KEYS[e.code]);
      this.onMenu(e.code);
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.release());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') { this.touch = true; document.body.classList.add('touch'); this.stickStart(e); return; }
      if (e.button === 0) this.firing = true;
      if (e.button === 2) this.press('dodge');
    });
    addEventListener('pointermove', (e) => {
      if (this.stick?.id === e.pointerId) { this.stickMove(e); return; }
      if (e.pointerType !== 'touch') this.mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    });
    const up = (e: PointerEvent) => { if (this.stick?.id === e.pointerId) { this.stick = null; this.knob.hidden = true; } else if (e.pointerType !== 'touch') this.firing = false; };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    document.body.classList.toggle('touch', this.touch);
  }

  press(p: Press) { this.pressed.set(p, performance.now() / 1000 + BUFFER); }
  setFiring(on: boolean) { this.firing = on; }
  release() { this.held.clear(); this.pressed.clear(); this.firing = false; this.stick = null; this.knob.hidden = true; }

  private stickStart(e: PointerEvent) {
    if (this.stick) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
    this.knob.hidden = false;
    this.knob.style.left = `${e.clientX}px`;
    this.knob.style.top = `${e.clientY}px`;
    this.stickMove(e);
  }
  private stickMove(e: PointerEvent) {
    const s = this.stick!, dx = e.clientX - s.x, dy = e.clientY - s.y, k = Math.min(1, 52 / (Math.hypot(dx, dy) || 1));
    s.dx = (dx * k) / 52; s.dy = (dy * k) / 52;
    (this.knob.firstElementChild as HTMLElement).style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  }

  read(w: World, stage: Stage): Intent {
    const i = idleIntent(), h = this.held, p = w.player;
    let sx = (h.has('KeyD') || h.has('ArrowRight') ? 1 : 0) - (h.has('KeyA') || h.has('ArrowLeft') ? 1 : 0);
    let sy = (h.has('KeyS') || h.has('ArrowDown') ? 1 : 0) - (h.has('KeyW') || h.has('ArrowUp') ? 1 : 0);
    if (this.stick) { sx = this.stick.dx; sy = this.stick.dy; }
    // Screen axes to world axes for the fixed camera yaw.
    i.moveX = sx * Math.cos(CAMERA_YAW) + sy * Math.sin(CAMERA_YAW);
    i.moveZ = -sx * Math.sin(CAMERA_YAW) + sy * Math.cos(CAMERA_YAW);
    i.attack = this.firing;
    if (this.touch) this.autoAim(i, w);
    else {
      this.ray.setFromCamera(this.mouse, stage.camera);
      if (this.ray.ray.intersectPlane(this.plane, this.hit)) { i.aimX = this.hit.x; i.aimZ = this.hit.z; }
    }
    const now = performance.now() / 1000;
    for (const [k, until] of this.pressed) {
      if (now > until) { this.pressed.delete(k); continue; }
      if (k === 'q' || k === 'e' || k === 'r') { if (p.busy && p.cooldowns[k] <= 0) i.skill = k; else { i.skill = k; this.pressed.delete(k); } if (p.cooldowns[k] > 0) this.pressed.delete(k); } else { i[k] = true; this.pressed.delete(k); }
    }
    return i;
  }

  private autoAim(i: Intent, w: World) {
    const p = w.player;
    const foe = w.mobs.filter((m) => !m.dead && m.distanceTo(p.pos.x, p.pos.z) < 15 && w.nav.clear(p.pos.x, p.pos.z, m.pos.x, m.pos.z)).sort((a, b) => a.distanceTo(p.pos.x, p.pos.z) - b.distanceTo(p.pos.x, p.pos.z))[0];
    if (foe) { i.aimX = foe.pos.x; i.aimZ = foe.pos.z; return; }
    const a = Math.hypot(i.moveX, i.moveZ) > 0.1 ? Math.atan2(i.moveX, i.moveZ) : p.facing;
    i.aimX = p.pos.x + Math.sin(a) * 7;
    i.aimZ = p.pos.z + Math.cos(a) * 7;
  }

  get lead(): { x: number; y: number } { return this.touch ? { x: 0, y: 0 } : { x: this.mouse.x, y: this.mouse.y }; }
}
