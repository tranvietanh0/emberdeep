import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CHARACTERS = ['knight', 'barbarian', 'mage', 'rogue', 'rogue_hooded', 'skeleton_minion', 'skeleton_rogue', 'skeleton_mage', 'skeleton_warrior'];
const LOWER_BODY = /^(root|hips|upperleg|lowerleg|foot|toes)/;

export interface PropPart { name: string; geometry: THREE.BufferGeometry }
export interface Assets {
  characters: Map<string, THREE.Object3D>;
  /** Every clip split in two so legs can run while the arms swing. */
  clips: Map<string, { lower: THREE.AnimationClip; upper: THREE.AnimationClip; duration: number }>;
  props: Map<string, PropPart[]>;
  propMaterial: THREE.MeshStandardMaterial;
  arms: Map<string, PropPart[]>;
  armsMaterial: THREE.MeshStandardMaterial;
}

function matte(m: THREE.Material): THREE.MeshStandardMaterial {
  const s = m as THREE.MeshStandardMaterial;
  s.metalness = 0;
  s.roughness = 0.82;
  return s;
}

/** Body parts arrive as separate skinned meshes. Merging them cuts draw calls per character from 9 to about 3. */
function mergeSkinned(root: THREE.Object3D) {
  const groups = new Map<string, THREE.SkinnedMesh[]>();
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh) {
      const key = (m.material as THREE.Material).name;
      groups.set(key, [...(groups.get(key) ?? []), m]);
    }
  });
  for (const list of groups.values()) {
    const first = list[0];
    const merged = new THREE.SkinnedMesh(mergeGeometries(list.map((m) => m.geometry)), first.material);
    merged.name = first.name;
    merged.bind(first.skeleton, first.bindMatrix);
    list.forEach((m) => m.removeFromParent());
    root.add(merged);
  }
}

function splitClip(clip: THREE.AnimationClip) {
  const pick = (lower: boolean) =>
    new THREE.AnimationClip(`${clip.name}|${lower ? 'lower' : 'upper'}`, clip.duration, clip.tracks.filter((t) => LOWER_BODY.test(t.name) === lower));
  return { lower: pick(true), upper: pick(false), duration: clip.duration };
}

function readParts(scene: THREE.Object3D): { parts: Map<string, PropPart[]>; material: THREE.MeshStandardMaterial } {
  const parts = new Map<string, PropPart[]>();
  let material: THREE.MeshStandardMaterial | undefined;
  scene.updateMatrixWorld(true);
  for (const holder of scene.children) {
    const list: PropPart[] = [];
    holder.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      material ??= matte(m.material as THREE.Material);
      list.push({ name: m.name, geometry: m.geometry.clone().applyMatrix4(m.matrixWorld) });
    });
    parts.set(holder.name, list);
  }
  if (!material) throw new Error('Prop file contains no meshes');
  return { parts, material };
}

/** One dropped request should not stop the game from starting. The last failure is passed on. */
async function retry<T>(run: () => Promise<T>, attempts = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await run(); } catch (e) {
      if (i >= attempts) throw e;
      console.info(`Retrying a failed download (${i})`, e);
      await new Promise((r) => setTimeout(r, 500 * i));
    }
  }
}

export async function loadAssets(onProgress: (ratio: number) => void): Promise<Assets> {
  const loader = new GLTFLoader();
  let done = 0;
  const total = CHARACTERS.length + 3;
  const load = async (name: string) => {
    const gltf = await retry(() => loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb`));
    onProgress(++done / total);
    return gltf;
  };
  const [anims, dungeon, arms, ...chars] = await Promise.all([load('anims'), load('dungeon'), load('arms'), ...CHARACTERS.map(load)]);
  const characters = new Map<string, THREE.Object3D>();
  chars.forEach((g, i) => {
    mergeSkinned(g.scene);
    g.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false; // skinned bounds do not follow the pose; entities are culled by distance instead
      matte(m.material as THREE.Material);
    });
    characters.set(CHARACTERS[i], g.scene);
  });
  const p = readParts(dungeon.scene), a = readParts(arms.scene);
  return {
    characters, clips: new Map(anims.animations.map((c) => [c.name, splitClip(c)])),
    props: p.parts, propMaterial: p.material, arms: a.parts, armsMaterial: a.material,
  };
}
