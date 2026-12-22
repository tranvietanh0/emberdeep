/**
 * Builds public/models/*.glb from the original KayKit CC0 packs.
 * Usage: node scripts/build-assets.mjs <folder containing the three cloned KayKit repos>
 *
 * All KayKit characters share one rig, so animation clips are shipped once (anims.glb)
 * and every character file carries only its mesh. Props are merged into a single file.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, resample, unpartition, mergeDocuments } from '@gltf-transform/functions';
import fs from 'node:fs';
import path from 'node:path';

const SRC = process.argv[2];
if (!SRC) throw new Error('Pass the folder that contains the cloned KayKit repositories');
const OUT = path.resolve('public/models');
fs.mkdirSync(OUT, { recursive: true });

const HEROES = `${SRC}/KayKit-Character-Pack-Adventures-1.0/addons/kaykit_character_pack_adventures`;
const SKELS = `${SRC}/KayKit-Character-Pack-Skeletons-1.0/addons/kaykit_character_pack_skeletons`;
const PROPS = `${SRC}/KayKit-Dungeon-Remastered-1.0/addons/kaykit_dungeon_remastered/Assets/gltf`;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

const CLIPS = `1H_Melee_Attack_Chop 1H_Melee_Attack_Jump_Chop 1H_Melee_Attack_Slice_Diagonal
1H_Melee_Attack_Slice_Horizontal 1H_Melee_Attack_Stab 2H_Melee_Attack_Chop 2H_Melee_Attack_Slice
2H_Melee_Attack_Spinning 2H_Melee_Idle 2H_Ranged_Aiming 2H_Ranged_Shoot Block_Attack Cheer Death_A
Death_C_Skeletons Dodge_Forward Dualwield_Melee_Attack_Slice Hit_A Idle Idle_Combat Interact Jump_Full_Short
Running_A Running_C Skeletons_Awaken_Floor Skeletons_Inactive_Floor_Pose Spawn_Ground Spellcast_Long
Spellcast_Raise Spellcast_Shoot Spellcast_Summon Taunt Taunt_Longer Throw Use_Item
Walking_A Walking_D_Skeletons`.split(/\s+/);

const PROP_NAMES = `floor_tile_large floor_tile_large_rocks floor_tile_small floor_tile_small_broken_A
floor_tile_small_broken_B floor_tile_small_decorated floor_tile_small_weeds_A floor_dirt_large floor_dirt_large_rocky
floor_tile_big_grate floor_tile_big_spikes floor_wood_large_dark wall wall_cracked wall_arched wall_archedwindow_gated
wall_shelves wall_pillar barrier barrier_column pillar pillar_decorated column torch_mounted candle_triple
chest chest_gold barrel_large barrel_large_decorated barrel_small barrel_small_stack box_large box_small box_stacked crates_stacked
keg_decorated rubble_half table_long_decorated_A table_long_broken table_medium_tablecloth_decorated_B table_small_decorated_B
chair stool coin coin_stack_medium coin_stack_large trunk_large_A sword_shield sword_shield_gold bottle_A_brown key
banner_patternA_red banner_patternA_green banner_patternA_blue banner_patternA_yellow banner_patternC_white
banner_triple_red banner_triple_green banner_triple_blue banner_triple_yellow banner_triple_white`.split(/\s+/);

/** Bones that only exist for the IK authoring setup and carry no skin weights. */
const HELPER = /^(kneeIK|control|heelIK|IK-|elbowIK|handIK)/;

/** Disposing an animation leaves its samplers behind, and those keep every keyframe buffer alive. */
function dropAnimation(anim) {
  anim.listChannels().forEach((c) => c.dispose());
  anim.listSamplers().forEach((s) => s.dispose());
  anim.dispose();
}

async function character(src, name) {
  const doc = await io.read(src);
  doc.getRoot().listAnimations().forEach(dropAnimation);
  await doc.transform(dedup(), prune());
  await io.write(`${OUT}/${name}.glb`, doc);
}

async function animations() {
  const doc = await io.read(`${SKELS}/Characters/gltf/Skeleton_Minion.glb`);
  const root = doc.getRoot();
  for (const a of root.listAnimations()) {
    if (!CLIPS.includes(a.getName())) { dropAnimation(a); continue; }
    for (const c of a.listChannels()) {
      const isScale = c.getTargetPath() === 'scale';
      if (HELPER.test(c.getTargetNode().getName()) || isScale) { c.getSampler().dispose(); c.dispose(); }
    }
  }
  const missing = CLIPS.filter((c) => !root.listAnimations().some((a) => a.getName() === c));
  if (missing.length) throw new Error(`Missing clips: ${missing}`);
  root.listNodes().forEach((n) => { n.setMesh(null); n.setSkin(null); });
  root.listSkins().forEach((s) => s.dispose());
  await doc.transform(resample(), prune({ keepLeaves: true }), dedup());
  await io.write(`${OUT}/anims.glb`, doc);
}

async function bundle(files, name) {
  let target = null;
  for (const [file, id] of files) {
    const doc = await io.read(file);
    const scene = doc.getRoot().listScenes()[0];
    const holder = doc.createNode(id);
    for (const n of scene.listChildren()) {
      if (n.getName() === id) n.setName(`${id}__mesh`);
      holder.addChild(n);
    }
    scene.addChild(holder);
    if (!target) { target = doc; continue; }
    mergeDocuments(target, doc);
  }
  const [main, ...rest] = target.getRoot().listScenes();
  for (const s of rest) { s.listChildren().forEach((n) => main.addChild(n)); s.dispose(); }
  target.getRoot().listAnimations().forEach(dropAnimation);
  await target.transform(dedup(), prune(), unpartition());
  await io.write(`${OUT}/${name}.glb`, target);
}

const propFile = (n) => {
  const f = [`${PROPS}/${n}.gltf.glb`, `${PROPS}/${n}.glb`].find((p) => fs.existsSync(p));
  if (!f) throw new Error(`Prop not found: ${n}`);
  return [f, n];
};

await Promise.all([
  ...['Knight', 'Barbarian', 'Mage', 'Rogue', 'Rogue_Hooded'].map((n) =>
    character(`${HEROES}/Characters/gltf/${n}.glb`, n.toLowerCase())),
  ...['Minion', 'Rogue', 'Mage', 'Warrior'].map((n) =>
    character(`${SKELS}/Characters/gltf/Skeleton_${n}.glb`, `skeleton_${n.toLowerCase()}`)),
  animations(),
  bundle(PROP_NAMES.map(propFile), 'dungeon'),
  bundle(['Axe', 'Blade', 'Crossbow', 'Staff', 'Shield_Large_A', 'Shield_Small_A', 'Arrow'].map((n) =>
    [`${SKELS}/Assets/gltf/Skeleton_${n}.gltf`, n.toLowerCase()]), 'arms'),
]);
for (const f of fs.readdirSync(OUT)) console.log(f, Math.round(fs.statSync(`${OUT}/${f}`).size / 1024), 'KB');
