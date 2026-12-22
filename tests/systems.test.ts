import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { CLASS_IDS } from '../src/data/classes';
import { RARITIES, SLOTS } from '../src/data/items';
import { TALENTS, canLearn } from '../src/data/talents';
import { isUpgrade, rollItem, rollRarity, sellValue, buyValue } from '../src/systems/loot';
import { MAX_LEVEL, armorReduction, computeStats, gearScore, xpForLevel } from '../src/systems/stats';

describe('loot', () => {
  it('makes rarer items stronger on average', () => {
    const rng = new Rng(1);
    const mean = RARITIES.map((r) => Array.from({ length: 300 }, () => gearScore(rollItem(rng, 'knight', 8, r))).reduce((a, b) => a + b) / 300);
    for (let i = 1; i < mean.length; i++) expect(mean[i]).toBeGreaterThan(mean[i - 1]);
  });
  it('gives better drops with more luck', () => {
    const rate = (luck: number) => { const rng = new Rng(5); let n = 0; for (let i = 0; i < 4000; i++) if (RARITIES.indexOf(rollRarity(rng, luck)) >= 3) n++; return n; };
    expect(rate(3)).toBeGreaterThan(rate(0) * 2);
  });
  it('cannot be farmed by buying and reselling', () => {
    const item = rollItem(new Rng(2), 'mage', 5, 'rare');
    expect(buyValue(item)).toBeGreaterThan(sellValue(item));
  });
});

describe('stats', () => {
  it('keeps every build inside its caps', () => {
    const rng = new Rng(3);
    const talents = Object.fromEntries(TALENTS.map((t) => [t.id, t.max]));
    for (const cls of CLASS_IDS) {
      const gear = Object.fromEntries(SLOTS.map((s) => [s, { ...rollItem(rng, cls, 40, 'legendary', s), plus: 5 }]));
      const s = computeStats(cls, MAX_LEVEL, gear, talents);
      expect(s.crit).toBeLessThanOrEqual(75);
      expect(s.cdr).toBeLessThanOrEqual(45);
      expect(armorReduction(s.armor, 1)).toBeLessThanOrEqual(0.75);
      expect(Object.values(s).every(Number.isFinite)).toBe(true);
    }
  });
  it('treats an empty slot as an upgrade and needs more xp each level', () => {
    expect(isUpgrade(rollItem(new Rng(4), 'rogue', 1, 'common'), undefined)).toBe(true);
    for (let l = 2; l < MAX_LEVEL; l++) expect(xpForLevel(l)).toBeGreaterThan(xpForLevel(l - 1));
  });
});

describe('talents', () => {
  it('locks deep talents behind spent points', () => {
    const ruin = TALENTS.find((t) => t.id === 'ruin')!;
    expect(canLearn(ruin, {}, 5)).toBe(false);
    expect(canLearn(ruin, { might: 5, vigor: 5, precision: 1 }, 1)).toBe(true);
    expect(canLearn(ruin, { might: 5, vigor: 5, precision: 1 }, 0)).toBe(false);
  });
});
