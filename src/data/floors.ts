import type { EnemyId } from './enemies';

export interface FloorDef {
  name: string;
  intro: string;
  rooms: number;
  density: number;
  enemies: [EnemyId, number][];
  hazard: 'none' | 'spikes' | 'lava';
  /** Base item level of drops. */
  itemLevel: number;
  tint: number;
  fog: number;
  sky: number;
  ground: number;
  key: number;
  keyPower: number;
  torch: number;
  accent: number;
  banner: string;
  dirt: number;
  music: { root: number; scale: number[] };
}

const MINOR = [0, 2, 3, 5, 7, 8, 10];
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];

export const FLOORS: FloorDef[] = [
  { name: 'The Forgotten Cellars', intro: 'The keep burned out the night the Ember was stolen. What is left of the garrison still walks its rounds.', rooms: 7, density: 0.85, enemies: [['shambler', 7], ['stalker', 2]], hazard: 'none', itemLevel: 1, tint: 0xfff4e6, fog: 0x0f0b12, sky: 0x8c86b8, ground: 0x43342c, key: 0xffe2c0, keyPower: 1.5, torch: 0xff9a48, accent: 0xffa04a, banner: 'red', dirt: 0.05, music: { root: 45, scale: MINOR } },
  { name: 'The Bone Crypts', intro: 'Someone has been waking the dead in alphabetical order. They have reached the letter O.', rooms: 8, density: 1, enemies: [['shambler', 5], ['stalker', 2], ['marksman', 2], ['acolyte', 2], ['bonecaller', 1]], hazard: 'spikes', itemLevel: 4, tint: 0xe9eee2, fog: 0x070f10, sky: 0x7f95a8, ground: 0x2b3430, key: 0xffe6c4, keyPower: 1.35, torch: 0xa6e878, accent: 0x9bea62, banner: 'green', dirt: 0.2, music: { root: 43, scale: PHRYGIAN } },
  { name: 'The Rime Reliquary', intro: 'Relics keep best in the cold. So do the people who came to steal them.', rooms: 8, density: 1.05, enemies: [['stalker', 4], ['marksman', 3], ['acolyte', 2], ['reaver', 2], ['shambler', 3]], hazard: 'spikes', itemLevel: 7, tint: 0xe2edff, fog: 0x081120, sky: 0x8fb0e0, ground: 0x2e3a54, key: 0xe4ecff, keyPower: 1.6, torch: 0x86ccff, accent: 0x7fd4ff, banner: 'blue', dirt: 0, music: { root: 47, scale: DORIAN } },
  { name: 'The Ember Forge', intro: 'The heat comes back all at once. Down here they are melting the Ember into crowns.', rooms: 9, density: 1.1, enemies: [['cinderling', 4], ['reaver', 3], ['acolyte', 2], ['marksman', 2], ['stalker', 2], ['bonecaller', 1]], hazard: 'lava', itemLevel: 10, tint: 0xe6dcda, fog: 0x120709, sky: 0x73789c, ground: 0x4c2820, key: 0xffd9bc, keyPower: 1.15, torch: 0xff7636, accent: 0xff6a24, banner: 'yellow', dirt: 0.08, music: { root: 41, scale: PHRYGIAN } },
  { name: 'The Hollow Throne', intro: 'The Ember is close enough to hear. So is he.', rooms: 5, density: 1.25, enemies: [['reaver', 4], ['acolyte', 3], ['stalker', 3], ['bonecaller', 1], ['cinderling', 2]], hazard: 'spikes', itemLevel: 13, tint: 0xeee8f6, fog: 0x0b0815, sky: 0x8088c0, ground: 0x302a48, key: 0xffe4c8, keyPower: 1.35, torch: 0xc68aff, accent: 0xc478ff, banner: 'white', dirt: 0, music: { root: 40, scale: MINOR } },
];
