import { Rng } from '../core/rng';
import { CLASSES, type ClassId } from '../data/classes';
import {
  AFFIX_POOL, EPITHETS, POWERS, RARITIES, RARITY, SLOTS, SLOT_BASE, SLOT_NOUNS,
  type Affix, type Item, type PowerId, type Rarity, type Slot,
} from '../data/items';
import { gearScore } from './stats';

const round1 = (n: number) => Math.round(n * 10) / 10;

/** `luck` shifts weight from common toward the rarer tiers: 0 normal kill, 1 elite, 2 chest, 3+ boss. */
export function rollRarity(rng: Rng, luck: number): Rarity {
  const weights = [60 / (1 + luck * 1.6), 28, 9 + luck * 6, 2.4 + luck * 3.4, 0.5 + luck * 1.3];
  return rng.weighted(RARITIES.map((r, i) => [r, weights[i]] as const));
}

let nextId = 1;
export const reserveIds = (above: number) => { nextId = Math.max(nextId, above + 1); };

export function rollItem(rng: Rng, cls: ClassId, level: number, rarity: Rarity, slot: Slot = rng.pick(SLOTS)): Item {
  const r = RARITY[rarity];
  const base: Affix[] = SLOT_BASE[slot].map(([stat, start, growth]) => ({
    stat, value: Math.max(0.5, round1((start + growth * (level - 1)) * r.power * rng.range(0.92, 1.08))),
  }));
  const picks = rng.shuffle([...AFFIX_POOL]).slice(0, r.affixes);
  const affixes: Affix[] = picks.map(([stat, min, max, growth]) => ({ stat, value: round1(rng.range(min, max) + growth * (level - 1)) }));
  const noun = slot === 'weapon' ? CLASSES[cls].weapon : slot === 'offhand' ? CLASSES[cls].offhand : rng.pick(SLOT_NOUNS[slot]);
  const power = rarity === 'legendary' ? rng.pick(Object.keys(POWERS) as PowerId[]) : undefined;
  const prefix = power ? POWERS[power].name : picks[0]?.[4] ?? 'Worn';
  const suffix = r.affixes >= 3 ? ` ${rng.pick(EPITHETS)}` : '';
  return { id: nextId++, slot, rarity, name: `${prefix} ${noun}${suffix}`, level, base, affixes, power, plus: 0 };
}

export const sellValue = (item: Item) =>
  Math.round((6 + item.level * 3) * (1 + RARITIES.indexOf(item.rarity) * 1.3) * (1 + item.plus * 0.4));
export const buyValue = (item: Item) => sellValue(item) * 4;
export const MAX_PLUS = 5;
export const upgradeCost = (item: Item) =>
  Math.round((18 + item.level * 7) * (1 + RARITIES.indexOf(item.rarity) * 0.45) * (1 + item.plus * 0.8));

export const isUpgrade = (item: Item, worn: Item | undefined) => !worn || gearScore(item) > gearScore(worn) * 1.01;

export function starterGear(cls: ClassId): Partial<Record<Slot, Item>> {
  const rng = new Rng(7);
  return { weapon: rollItem(rng, cls, 1, 'common', 'weapon'), chest: rollItem(rng, cls, 1, 'common', 'chest') };
}

export function merchantStock(rng: Rng, cls: ClassId, level: number): Item[] {
  return rng.shuffle([...SLOTS]).slice(0, 6).map((slot, i) => rollItem(rng, cls, level + 1, i < 2 ? 'magic' : i < 5 ? 'rare' : 'epic', slot));
}
