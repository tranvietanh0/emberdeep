import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Assets } from '../core/assets';

type Layer = 'lower' | 'upper';
export interface PlayOptions { layer?: Layer | 'full'; loop?: boolean; time?: number; fade?: number }

const FLASH = new THREE.Color(0xffffff);

/** A character instance: cloned skeleton, its own tintable material, and a two-layer animator. */
export class Rig {
  readonly root = new THREE.Group();
  private readonly body: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private readonly current: Record<Layer, { name: string; action: THREE.AnimationAction } | null> = { lower: null, upper: null };
  private readonly materials: THREE.MeshStandardMaterial[] = [];
  private readonly base: { emissive: THREE.Color; power: number }[] = [];
  private flash = 0;

  constructor(private readonly assets: Assets, model: string, scale = 1) {
    const proto = assets.characters.get(model);
    if (!proto) throw new Error(`Unknown character model "${model}"`);
    this.body = clone(proto);
    this.body.scale.setScalar(scale);
    this.root.add(this.body);
    this.mixer = new THREE.AnimationMixer(this.body);
    const own = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    this.body.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const src = m.material as THREE.MeshStandardMaterial;
      let mat = own.get(src);
      if (!mat) { mat = src.clone(); own.set(src, mat); this.materials.push(mat); this.base.push({ emissive: mat.emissive.clone(), power: mat.emissiveIntensity }); }
      m.material = mat;
      if (m.name.endsWith('_Eyes')) m.castShadow = false;
    });
  }

  /** Shows only the listed handheld meshes; three.js strips dots and spaces from node names. */
  setGear(all: string[], visible: string[]) {
    const clean = (n: string) => THREE.PropertyBinding.sanitizeNodeName(n);
    const show = new Set(visible.map(clean));
    for (const name of all) { const o = this.body.getObjectByName(clean(name)); if (o) o.visible = show.has(clean(name)); }
  }

  attach(bone: string, prop: string) {
    const slot = this.body.getObjectByName(bone);
    const parts = this.assets.arms.get(prop);
    if (!slot || !parts) throw new Error(`Cannot attach "${prop}" to "${bone}"`);
    for (const p of parts) { const m = new THREE.Mesh(p.geometry, this.assets.armsMaterial); m.castShadow = true; slot.add(m); }
  }

  /** Colours the glowing eyes and gives the body a faint rim of the same colour. */
  tint(color: number, body = 0.12) {
    this.materials.forEach((m, i) => {
      const eyes = !m.map;
      this.base[i].emissive.set(color);
      this.base[i].power = eyes ? 5 : body;
      if (eyes) m.color.set(color);
      m.emissive.copy(this.base[i].emissive);
      m.emissiveIntensity = this.base[i].power;
    });
  }

  play(name: string, { layer = 'full', loop = true, time, fade = 0.12 }: PlayOptions = {}) {
    const clip = this.assets.clips.get(name);
    if (!clip) throw new Error(`Unknown clip "${name}"`);
    for (const l of (layer === 'full' ? ['lower', 'upper'] : [layer]) as Layer[]) {
      const prev = this.current[l];
      if (prev?.name === name && loop) { prev.action.timeScale = time ? clip.duration / time : 1; continue; }
      const action = this.mixer.clipAction(clip[l]);
      if (prev && prev.action !== action) prev.action.fadeOut(fade);
      action.reset();
      action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      action.clampWhenFinished = !loop;
      action.timeScale = time ? clip.duration / time : 1;
      if (prev && prev.action !== action) action.fadeIn(fade);
      action.play();
      this.current[l] = { name, action };
    }
  }

  hitFlash() { this.flash = 1; }

  update(dt: number) {
    this.mixer.update(dt);
    if (this.flash <= 0) return;
    this.flash = Math.max(0, this.flash - dt * 7);
    this.materials.forEach((m, i) => {
      m.emissive.copy(this.base[i].emissive).lerp(FLASH, this.flash);
      m.emissiveIntensity = this.base[i].power + this.flash * 0.55;
    });
  }

  setOpacity(v: number) { for (const m of this.materials) { m.transparent = v < 1; m.opacity = v; } }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.body);
    this.materials.forEach((m) => m.dispose());
    // Each clone owns a bone texture on the GPU.
    this.body.traverse((o) => { if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose(); });
    this.root.removeFromParent();
  }
}
