import type { StatKey } from '../systems/stats';

export interface TalentDef {
  id: string;
  name: string;
  icon: string;
  max: number;
  /** Points that must already be spent before this one opens. */
  needs: number;
  desc: string;
  stats?: Partial<Record<StatKey, number>>;
}

/** Stats are per rank. Masteries (q/e/r) are read directly by the skill code. */
export const TALENTS: TalentDef[] = [
  { id: 'might', name: 'Might', icon: 'rage', max: 5, needs: 0, desc: '+6% damage', stats: { dmgPct: 6 } },
  { id: 'vigor', name: 'Vigor', icon: 'heart', max: 5, needs: 0, desc: '+18 health, +0.6 health per second', stats: { hp: 18, regen: 0.6 } },
  { id: 'precision', name: 'Precision', icon: 'eye', max: 5, needs: 0, desc: '+3% critical chance', stats: { crit: 3 } },
  { id: 'q', name: 'First Mastery', icon: 'q', max: 3, needs: 3, desc: '+20% damage and -8% cooldown for your first skill' },
  { id: 'e', name: 'Second Mastery', icon: 'e', max: 3, needs: 3, desc: '+20% damage and -8% cooldown for your second skill' },
  { id: 'r', name: 'Final Mastery', icon: 'r', max: 3, needs: 3, desc: '+20% damage and -8% cooldown for your ultimate' },
  { id: 'haste', name: 'Quick Hands', icon: 'boots', max: 4, needs: 7, desc: '+5% attack speed, +2% movement', stats: { haste: 5, move: 2 } },
  { id: 'leech', name: 'Ember Thirst', icon: 'potion', max: 3, needs: 7, desc: '+1.5% of damage dealt returns as health', stats: { leech: 1.5 } },
  { id: 'ruin', name: 'Ruin', icon: 'skull', max: 3, needs: 11, desc: '+20% critical damage', stats: { critDmg: 20 } },
];

export type TalentRanks = Record<string, number>;
export const spentPoints = (t: TalentRanks) => Object.values(t).reduce((a, b) => a + b, 0);

export function canLearn(def: TalentDef, ranks: TalentRanks, points: number): boolean {
  return points > 0 && (ranks[def.id] ?? 0) < def.max && spentPoints(ranks) >= def.needs;
}
