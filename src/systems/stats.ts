import { CLASSES, type ClassId } from '../data/classes';
import { TALENTS, type TalentRanks } from '../data/talents';
import type { Item, Slot } from '../data/items';

export type StatKey =
  | 'dmg' | 'dmgPct' | 'hp' | 'armor' | 'crit' | 'critDmg' | 'haste' | 'leech' | 'cdr' | 'regen' | 'gold' | 'move' | 'thorns';
export type Stats = Record<StatKey, number>;
export type Equipment = Partial<Record<Slot, Item>>;

export const STAT_INFO: Record<StatKey, { label: string; suffix: string }> = {
  dmg: { label: 'Damage', suffix: '' }, dmgPct: { label: 'Damage', suffix: '%' }, hp: { label: 'Health', suffix: '' },
  armor: { label: 'Armour', suffix: '' }, crit: { label: 'Critical chance', suffix: '%' }, critDmg: { label: 'Critical damage', suffix: '%' },
  haste: { label: 'Attack speed', suffix: '%' }, leech: { label: 'Life steal', suffix: '%' }, cdr: { label: 'Cooldown reduction', suffix: '%' },
  regen: { label: 'Health per second', suffix: '' }, gold: { label: 'Gold found', suffix: '%' }, move: { label: 'Movement', suffix: '%' },
  thorns: { label: 'Thorns', suffix: '' },
};
export const STAT_KEYS = Object.keys(STAT_INFO) as StatKey[];

export const MAX_LEVEL = 20;
export const xpForLevel = (level: number) => Math.round(46 * Math.pow(level, 1.38));
/** Each smith upgrade adds 12% to the main stats of an item. */
export const upgradeFactor = (plus: number) => 1 + plus * 0.12;

export function itemStats(item: Item): Partial<Stats> {
  const out: Partial<Stats> = {};
  const f = upgradeFactor(item.plus);
  for (const a of item.base) out[a.stat] = (out[a.stat] ?? 0) + a.value * f;
  for (const a of item.affixes) out[a.stat] = (out[a.stat] ?? 0) + a.value;
  return out;
}

export function computeStats(cls: ClassId, level: number, gear: Equipment, talents: TalentRanks): Stats {
  const c = CLASSES[cls];
  const s = Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as Stats;
  s.hp = c.hp + c.hpPerLevel * (level - 1);
  s.dmg = c.damage + 1.8 * (level - 1);
  s.armor = c.armor + 1.5 * (level - 1);
  s.crit = c.crit;
  s.critDmg = 60;
  s.regen = 0.8;
  const add = (part: Partial<Stats>, n = 1) => { for (const k of STAT_KEYS) s[k] += (part[k] ?? 0) * n; };
  for (const item of Object.values(gear)) if (item) add(itemStats(item));
  for (const t of TALENTS) if (t.stats) add(t.stats, talents[t.id] ?? 0);
  s.crit = Math.min(s.crit, 75);
  s.cdr = Math.min(s.cdr, 45);
  s.haste = Math.min(s.haste, 80);
  s.move = Math.min(s.move, 40);
  s.leech = Math.min(s.leech, 12);
  return s;
}

/** Share of damage removed by armour. Has diminishing returns and never reaches 75%. */
export const armorReduction = (armor: number, threat: number) => Math.min(0.75, armor / (armor + 55 + threat * 28));

/** One number for "is this better": used by the compare arrow and by the autopilot. */
export function gearScore(item: Item): number {
  const w: Stats = { dmg: 5, dmgPct: 2.2, hp: 0.45, armor: 0.9, crit: 2.4, critDmg: 0.5, haste: 2, leech: 7, cdr: 1.6, regen: 4, gold: 0.15, move: 1.2, thorns: 0.4 };
  const st = itemStats(item);
  return STAT_KEYS.reduce((a, k) => a + (st[k] ?? 0) * w[k], 0) + (item.power ? 25 : 0);
}
