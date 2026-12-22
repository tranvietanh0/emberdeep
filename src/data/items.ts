import type { StatKey } from '../systems/stats';

export type Slot = 'weapon' | 'offhand' | 'helm' | 'chest' | 'boots' | 'ring' | 'amulet';
export type Rarity = 'common' | 'magic' | 'rare' | 'epic' | 'legendary';
export type PowerId = 'cinder' | 'tempest' | 'bulwark' | 'echo' | 'rime' | 'midas';

export const SLOTS: Slot[] = ['weapon', 'offhand', 'helm', 'chest', 'boots', 'ring', 'amulet'];
export const RARITIES: Rarity[] = ['common', 'magic', 'rare', 'epic', 'legendary'];
export const RARITY: Record<Rarity, { color: string; hex: number; affixes: number; power: number; label: string }> = {
  common: { color: '#c9c2b4', hex: 0xc9c2b4, affixes: 0, power: 1, label: 'Common' },
  magic: { color: '#6fb4ff', hex: 0x4a9bff, affixes: 1, power: 1.1, label: 'Magic' },
  rare: { color: '#ffd65c', hex: 0xffc72e, affixes: 2, power: 1.22, label: 'Rare' },
  epic: { color: '#c98bff', hex: 0xa64dff, affixes: 3, power: 1.36, label: 'Epic' },
  legendary: { color: '#ff8b3d', hex: 0xff6a14, affixes: 4, power: 1.55, label: 'Legendary' },
};

export const POWERS: Record<PowerId, { name: string; desc: string }> = {
  cinder: { name: 'Cinderheart', desc: 'Slain enemies explode for 80% of your damage.' },
  tempest: { name: 'Tempest', desc: 'Critical hits arc lightning to 3 nearby foes.' },
  bulwark: { name: 'Last Wall', desc: 'Take half damage while below 35% health.' },
  echo: { name: 'Echoing', desc: 'Skills have a 25% chance to skip their cooldown.' },
  rime: { name: 'Rimebound', desc: 'Hits have a 12% chance to freeze.' },
  midas: { name: 'Gilded', desc: 'Every 100 gold you carry adds 1% damage, up to 30%.' },
};

export interface Affix { stat: StatKey; value: number }
export interface Item {
  id: number;
  slot: Slot;
  rarity: Rarity;
  name: string;
  level: number;
  /** Main stats of the slot, before upgrades. */
  base: Affix[];
  affixes: Affix[];
  power?: PowerId;
  /** Smith upgrades, 0 to 5. */
  plus: number;
}

/** Main stat per slot: [stat, value at item level 1, growth per level]. */
export const SLOT_BASE: Record<Slot, [StatKey, number, number][]> = {
  weapon: [['dmg', 5, 2.1]],
  offhand: [['armor', 5, 1.7], ['dmg', 1, 0.5]],
  helm: [['armor', 4, 1.5], ['hp', 6, 2]],
  chest: [['armor', 7, 2.3], ['hp', 12, 4]],
  boots: [['armor', 3, 1.2], ['move', 4, 0.15]],
  ring: [['crit', 3, 0.25], ['dmg', 1, 0.5]],
  amulet: [['hp', 10, 3.4], ['regen', 0.6, 0.12]],
};

/** Rollable affixes: [stat, min, max, growth per item level, name fragment]. */
export const AFFIX_POOL: [StatKey, number, number, number, string][] = [
  ['dmg', 1, 3, 0.55, 'Savage'], ['dmgPct', 3, 7, 0.35, 'Wrathful'], ['hp', 8, 16, 2.4, 'Stalwart'],
  ['armor', 3, 6, 0.9, 'Plated'], ['crit', 2, 5, 0.18, 'Keen'], ['critDmg', 8, 18, 1, 'Cruel'],
  ['haste', 3, 7, 0.25, 'Swift'], ['leech', 0.6, 1.3, 0.05, 'Thirsting'], ['cdr', 3, 6, 0.25, 'Focused'],
  ['regen', 0.4, 1, 0.12, 'Mending'], ['gold', 8, 20, 1, 'Greedy'], ['move', 2, 5, 0.1, 'Fleet'], ['thorns', 3, 7, 1.4, 'Barbed'],
];

export const SLOT_NOUNS: Record<Exclude<Slot, 'weapon' | 'offhand'>, string[]> = {
  helm: ['Helm', 'Hood', 'Visage'], chest: ['Hauberk', 'Vest', 'Mantle'], boots: ['Greaves', 'Treads', 'Boots'],
  ring: ['Band', 'Signet', 'Loop'], amulet: ['Pendant', 'Charm', 'Locket'],
};
export const EPITHETS = ['of the Undercroft', 'of Cold Ash', 'of Marrow', 'of the Last Watch', 'of Kindling', 'of Sunken Bells', 'of the Pyre', 'of Quiet Graves'];
