import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { damp } from '../core/rng';
import type { FloorDef } from '../data/floors';

export type Quality = 'low' | 'medium' | 'high';
export const CAMERA_YAW = Math.PI / 4;

const GRADE = {
  uniforms: { tDiffuse: { value: null }, hurt: { value: 0 }, low: { value: 0 }, time: { value: 0 } },
  vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float hurt, low, time; varying vec2 v;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, v).rgb;
      float d = length((v - 0.5) * vec2(1.05, 1.0));
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 1.12);
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.35);
      c *= 1.0 - smoothstep(0.38, 0.95, d) * 0.75;
      float pulse = low * (0.6 + 0.4 * sin(time * 5.0));
      c = mix(c, vec3(0.65, 0.03, 0.02), smoothstep(0.3, 0.85, d) * clamp(hurt + pulse * 0.55, 0.0, 0.8));
      c += (hash(v + fract(time)) - 0.5) * 0.018;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

/** Owns the renderer, camera, lights and post-processing. Knows nothing about game rules. */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 1, 160);
  readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly grade: ShaderPass;
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 0.9);
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1.5);
  readonly heroLight = new THREE.PointLight(0xffc890, 60, 18, 1.6);
  private readonly focus = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private trauma = 0;
  private distance = 25;
  private quality: Quality = 'high';
  shakeEnabled = true;
  zoom = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.55, 0.92);
    this.grade = new ShaderPass(GRADE);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(this.grade);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 3;
    const s = this.sun.shadow.camera;
    s.left = s.bottom = -26; s.right = s.top = 26; s.near = 1; s.far = 80;
    this.scene.add(this.hemi, this.sun, this.sun.target, this.heroLight);
    this.scene.fog = new THREE.Fog(0x000000, 28, 62);
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.bloom.enabled = q !== 'low';
    const size = q === 'high' ? 2048 : 1024;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.sun.castShadow = q !== 'low';
    this.resize();
  }

  private resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const cap = { low: 0.8, medium: 1.25, high: 2 }[this.quality];
    const ratio = Math.min(window.devicePixelRatio, cap);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.distance = w < h ? 32 : 25;
    this.camera.updateProjectionMatrix();
  }

  applyFloor(f: FloorDef) {
    this.scene.background = new THREE.Color(f.fog);
    (this.scene.fog as THREE.Fog).color.set(f.fog);
    this.hemi.color.set(f.sky);
    this.hemi.groundColor.set(f.ground);
    this.sun.color.set(f.key);
    this.sun.intensity = f.keyPower;
    this.heroLight.color.set(f.torch).lerp(new THREE.Color(0xffd2a0), 0.6);
  }

  shake(amount: number) { this.trauma = Math.min(1, this.trauma + amount); }
  hurt(amount: number) { this.grade.uniforms.hurt.value = Math.min(0.9, this.grade.uniforms.hurt.value + amount); }
  setLowHealth(v: number) { this.grade.uniforms.low.value = v; }

  /** Follows a point; `lead` nudges the view toward the cursor. */
  follow(x: number, z: number, leadX: number, leadZ: number, dt: number, snap = false) {
    const k = snap ? 1 : damp(7, dt);
    this.focus.x += (x + leadX - this.focus.x) * k;
    this.focus.z += (z + leadZ - this.focus.z) * k;
    const d = this.distance * this.zoom, pitch = 0.92;
    this.offset.set(Math.sin(CAMERA_YAW) * Math.cos(pitch), Math.sin(pitch), Math.cos(CAMERA_YAW) * Math.cos(pitch)).multiplyScalar(d);
    this.camera.position.copy(this.focus).add(this.offset);
    this.camera.lookAt(this.focus.x, 1, this.focus.z);
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    if (this.shakeEnabled && this.trauma > 0) {
      const t = performance.now() / 1000, a = this.trauma * this.trauma;
      this.camera.position.x += Math.sin(t * 61) * a * 0.9;
      this.camera.position.y += Math.sin(t * 73 + 2) * a * 0.9;
      this.camera.rotation.z += Math.sin(t * 57 + 1) * a * 0.03;
    }
    this.lightAt(x, z);
  }

  /** Keeps the shadow frustum on the action. Snapped to whole units so shadow edges do not crawl. */
  lightAt(x: number, z: number) {
    const sx = Math.round(x), sz = Math.round(z);
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.set(sx + 6, 30, sz - 17 + 30);
    this.heroLight.position.set(x + 1.5, 6.5, z + 1.5);
  }

  render(dt: number) {
    const u = this.grade.uniforms;
    u.time.value += dt;
    u.hurt.value = Math.max(0, u.hurt.value - dt * 1.8);
    this.composer.render(dt);
  }
}
