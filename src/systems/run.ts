import { CLASS_IDS, type ClassId } from '../data/classes';
import type { Item } from '../data/items';
import type { TalentRanks } from '../data/talents';
import { reserveIds, starterGear } from './loot';
import type { Equipment } from './stats';

export const BAG_SIZE = 24;
export const MAX_POTIONS = 5;
const KEY = 'emberdeep.save.v1';

/** Everything that survives between floors. Plain data, so it can be saved as JSON. */
export interface RunState {
  cls: ClassId;
  hard: boolean;
  /** 0-based floor index. */
  floor: number;
  /** How many times the game has been finished with this hero. */
  cycle: number;
  seed: number;
  level: number;
  xp: number;
  points: number;
  talents: TalentRanks;
  gold: number;
  potions: number;
  gear: Equipment;
  bag: Item[];
  stats: { kills: number; elites: number; time: number; damage: number; deaths: number; bestHit: number; gold: number };
}

export function newRun(cls: ClassId, hard: boolean, seed = Math.floor(Math.random() * 1e9)): RunState {
  return {
    cls, hard, floor: 0, cycle: 0, seed, level: 1, xp: 0, points: 0, talents: {}, gold: 0, potions: 3, gear: starterGear(cls), bag: [],
    stats: { kills: 0, elites: 0, time: 0, damage: 0, deaths: 0, bestHit: 0, gold: 0 },
  };
}

export function saveRun(run: RunState) {
  try { localStorage.setItem(KEY, JSON.stringify(run)); } catch (e) { console.warn('Save failed; progress lasts for this tab only.', e); }
}
export function clearSave() { try { localStorage.removeItem(KEY); } catch { /* storage blocked: nothing was saved either */ } }

export function loadRun(): RunState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const run = JSON.parse(raw) as RunState;
    if (!CLASS_IDS.includes(run.cls) || !run.gear || !Array.isArray(run.bag)) return null;
    reserveIds(Math.max(0, ...run.bag.map((i) => i.id), ...Object.values(run.gear).map((i) => i?.id ?? 0)));
    return run;
  } catch (e) {
    console.warn('Ignoring an unreadable save.', e);
    return null;
  }
}
