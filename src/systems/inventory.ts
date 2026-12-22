import type { Item, Slot } from '../data/items';
import { TALENTS, canLearn } from '../data/talents';
import { MAX_PLUS, buyValue, sellValue, upgradeCost } from './loot';
import { BAG_SIZE, type RunState } from './run';

/** Gear and talent operations. Each returns false when the rules forbid it, and then changes nothing. */
const take = (list: Item[], item: Item) => { const i = list.indexOf(item); if (i < 0) return false; list.splice(i, 1); return true; };

export function equip(run: RunState, item: Item): boolean {
  const at = run.bag.indexOf(item);
  if (at < 0) return false;
  const worn = run.gear[item.slot];
  if (worn) run.bag[at] = worn; else run.bag.splice(at, 1);
  run.gear[item.slot] = item;
  return true;
}
export function unequip(run: RunState, slot: Slot): boolean {
  const item = run.gear[slot];
  if (!item || run.bag.length >= BAG_SIZE) return false;
  delete run.gear[slot];
  run.bag.push(item);
  return true;
}
/** Selling to the merchant pays full value; scrapping in the field pays half. */
export const saleValue = (item: Item, atMerchant: boolean) => Math.max(1, Math.round(sellValue(item) * (atMerchant ? 1 : 0.5)));
export function sell(run: RunState, item: Item, atMerchant: boolean): boolean {
  if (!take(run.bag, item)) return false;
  run.gold += saleValue(item, atMerchant);
  return true;
}
export function buy(run: RunState, stock: Item[], item: Item): boolean {
  if (run.gold < buyValue(item) || run.bag.length >= BAG_SIZE || !take(stock, item)) return false;
  run.gold -= buyValue(item);
  run.bag.push(item);
  return true;
}
export function upgrade(run: RunState, item: Item): boolean {
  if (item.plus >= MAX_PLUS || run.gold < upgradeCost(item)) return false;
  run.gold -= upgradeCost(item);
  item.plus++;
  return true;
}
export function learn(run: RunState, id: string): boolean {
  const def = TALENTS.find((t) => t.id === id);
  if (!def || !canLearn(def, run.talents, run.points)) return false;
  run.points--;
  run.talents[id] = (run.talents[id] ?? 0) + 1;
  return true;
}
export const respecCost = (run: RunState) => run.level * 15;
export function respec(run: RunState): boolean {
  const spent = Object.values(run.talents).reduce((a, b) => a + b, 0);
  if (!spent || run.gold < respecCost(run)) return false;
  run.gold -= respecCost(run);
  run.points += spent;
  run.talents = {};
  return true;
}
