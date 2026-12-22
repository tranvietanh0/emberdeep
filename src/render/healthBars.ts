import * as THREE from 'three';
import type { Mob } from '../entities/mob';

const MAX = 48;

/** Small camera-facing health bars, drawn in a single call. Shown once a foe has been hurt. */
export class HealthBars {
  private readonly mesh: THREE.InstancedMesh;
  private readonly fill = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2);
  private readonly o = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('fill', this.fill);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      vertexShader: 'attribute vec2 fill; varying vec2 v; varying vec2 f; void main(){ v = uv; f = fill; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 v; varying vec2 f; void main(){
        float edge = step(0.02, v.x) * step(v.x, 0.98) * step(0.16, v.y) * step(v.y, 0.84);
        vec3 c = mix(vec3(0.78, 0.09, 0.05), vec3(0.95, 0.5, 0.05), f.y) * (0.75 + 0.5 * v.y);
        gl_FragColor = vec4(mix(vec3(0.015), c, edge * step(v.x, 0.02 + f.x * 0.96)), 0.88); }`,
    }), MAX);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  update(mobs: Mob[], camera: THREE.Camera) {
    let n = 0;
    for (const m of mobs) {
      if (n >= MAX) break;
      if (m.dead || m.isBoss || !m.awake || !m.rig.root.visible || (m.hp >= m.maxHp && !m.elite)) continue;
      this.o.position.set(m.pos.x, m.height + 0.55, m.pos.z);
      this.o.quaternion.copy(camera.quaternion);
      this.o.scale.set(m.elite ? 2 : 1.25, m.elite ? 0.24 : 0.17, 1);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(n, this.o.matrix);
      this.fill.setXY(n++, Math.max(0, m.hp / m.maxHp), m.elite ? 1 : 0);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.fill.needsUpdate = true;
  }
}
