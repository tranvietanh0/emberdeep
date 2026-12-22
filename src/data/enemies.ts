import type { Element } from './elements';

export type EnemyId = 'shambler' | 'cinderling' | 'stalker' | 'marksman' | 'acolyte' | 'bonecaller' | 'reaver';
export type AttackKind = 'swing' | 'slam' | 'lunge' | 'shoot' | 'summon' | 'explode';

export interface EnemyDef {
  id: EnemyId;
  name: string;
  model: string;
  /** [bone, prop from arms.glb] */
  arms: ['handslotr' | 'handslotl', string][];
  scale: number;
  radius: number;
  hp: number;
  damage: number;
  speed: number;
  xp: number;
  attack: AttackKind;
  element: Element;
  range: number;
  /** Seconds of warning before the hit lands. */
  windup: number;
  cooldown: number;
  clip: string;
  run: string;
  tint?: number;
}

export const ENEMIES: Record<EnemyId, EnemyDef> = {
  shambler: { id: 'shambler', name: 'Shambler', model: 'skeleton_minion', arms: [['handslotr', 'blade']], scale: 1, radius: 0.6, hp: 34, damage: 9, speed: 3.9, xp: 9, attack: 'swing', element: 'phys', range: 2.3, windup: 0.5, cooldown: 1.2, clip: '1H_Melee_Attack_Slice_Horizontal', run: 'Walking_D_Skeletons' },
  cinderling: { id: 'cinderling', name: 'Cinderling', model: 'skeleton_minion', arms: [], scale: 0.8, radius: 0.5, hp: 22, damage: 24, speed: 6.4, xp: 11, attack: 'explode', element: 'fire', range: 2.2, windup: 0.75, cooldown: 9, clip: 'Taunt', run: 'Running_C', tint: 0xff5a1f },
  stalker: { id: 'stalker', name: 'Stalker', model: 'skeleton_rogue', arms: [['handslotr', 'blade'], ['handslotl', 'blade']], scale: 1, radius: 0.6, hp: 40, damage: 11, speed: 5.9, xp: 14, attack: 'lunge', element: 'phys', range: 5.2, windup: 0.45, cooldown: 1.7, clip: 'Dualwield_Melee_Attack_Slice', run: 'Running_C' },
  marksman: { id: 'marksman', name: 'Marksman', model: 'skeleton_rogue', arms: [['handslotr', 'crossbow']], scale: 1, radius: 0.6, hp: 32, damage: 11, speed: 4.1, xp: 14, attack: 'shoot', element: 'phys', range: 13, windup: 0.65, cooldown: 1.9, clip: '2H_Ranged_Shoot', run: 'Running_C' },
  acolyte: { id: 'acolyte', name: 'Acolyte', model: 'skeleton_mage', arms: [['handslotr', 'staff']], scale: 1, radius: 0.6, hp: 38, damage: 14, speed: 3.6, xp: 17, attack: 'shoot', element: 'void', range: 12, windup: 0.75, cooldown: 2.2, clip: 'Spellcast_Shoot', run: 'Walking_D_Skeletons' },
  bonecaller: { id: 'bonecaller', name: 'Bonecaller', model: 'skeleton_mage', arms: [['handslotr', 'staff']], scale: 1.12, radius: 0.65, hp: 66, damage: 0, speed: 3.3, xp: 26, attack: 'summon', element: 'poison', range: 14, windup: 1.3, cooldown: 7, clip: 'Spellcast_Summon', run: 'Walking_D_Skeletons', tint: 0x7bd14f },
  reaver: { id: 'reaver', name: 'Reaver', model: 'skeleton_warrior', arms: [['handslotr', 'axe'], ['handslotl', 'shield_large_a']], scale: 1.18, radius: 0.8, hp: 98, damage: 21, speed: 3.7, xp: 28, attack: 'slam', element: 'phys', range: 3, windup: 0.85, cooldown: 1.9, clip: '1H_Melee_Attack_Chop', run: 'Walking_D_Skeletons' },
};

export type EliteId = 'frenzied' | 'molten' | 'rimed' | 'vampiric' | 'warded';
export const ELITES: Record<EliteId, { name: string; color: number }> = {
  frenzied: { name: 'Frenzied', color: 0xff3b3b },
  molten: { name: 'Molten', color: 0xff7a1a },
  rimed: { name: 'Rimed', color: 0x66ccff },
  vampiric: { name: 'Vampiric', color: 0xd0306a },
  warded: { name: 'Warded', color: 0xffd257 },
};
export const ELITE_IDS = Object.keys(ELITES) as EliteId[];

export type BossPattern = 'slam' | 'charge' | 'fan' | 'ring' | 'rain' | 'summon' | 'leap' | 'cross';
export interface BossDef {
  name: string;
  title: string;
  model: string;
  arms: ['handslotr' | 'handslotl', string][];
  scale: number;
  hp: number;
  damage: number;
  speed: number;
  xp: number;
  element: Element;
  tint: number;
  /** One pattern list per phase; phases split the health bar evenly. */
  phases: BossPattern[][];
  minion: EnemyId;
}

export const BOSSES: BossDef[] = [
  { name: 'Grask', title: 'The Cellar Butcher', model: 'skeleton_warrior', arms: [['handslotr', 'axe']], scale: 1.75, hp: 1250, damage: 24, speed: 4.1, xp: 130, element: 'phys', tint: 0xff4a2a, phases: [['slam', 'charge'], ['slam', 'charge', 'leap']], minion: 'shambler' },
  { name: 'Ossric', title: 'The Bonecaller', model: 'skeleton_mage', arms: [['handslotr', 'staff']], scale: 1.75, hp: 3700, damage: 42, speed: 3.6, xp: 210, element: 'poison', tint: 0x86e04a, phases: [['fan', 'summon', 'ring'], ['fan', 'rain', 'summon', 'ring']], minion: 'shambler' },
  { name: 'Veyra', title: 'The Rime Duelist', model: 'skeleton_rogue', arms: [['handslotr', 'blade'], ['handslotl', 'blade']], scale: 1.7, hp: 6600, damage: 64, speed: 5.6, xp: 320, element: 'frost', tint: 0x66ccff, phases: [['charge', 'fan', 'slam'], ['charge', 'charge', 'cross', 'leap']], minion: 'stalker' },
  { name: 'Vulkar', title: 'The Forge Tyrant', model: 'skeleton_warrior', arms: [['handslotr', 'axe'], ['handslotl', 'shield_large_a']], scale: 2, hp: 11000, damage: 90, speed: 4.2, xp: 460, element: 'fire', tint: 0xff6a14, phases: [['slam', 'rain', 'charge'], ['leap', 'rain', 'ring', 'slam', 'summon']], minion: 'cinderling' },
  { name: 'Malgrath', title: 'The Hollow King', model: 'skeleton_warrior', arms: [['handslotr', 'blade'], ['handslotl', 'shield_large_a']], scale: 2.35, hp: 22000, damage: 122, speed: 4.6, xp: 900, element: 'void', tint: 0xb44dff, phases: [['slam', 'charge', 'fan'], ['leap', 'ring', 'summon', 'cross'], ['rain', 'leap', 'ring', 'charge', 'cross']], minion: 'reaver' },
];
