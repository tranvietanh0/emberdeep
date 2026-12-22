import { CLASSES, type SkillSlot } from '../data/classes';
import { POWERS, RARITIES, RARITY, SLOTS, type Item } from '../data/items';
import { TALENTS, canLearn, spentPoints } from '../data/talents';
import { buy, equip, learn, respec, respecCost, saleValue, sell, unequip, upgrade } from '../systems/inventory';
import { MAX_PLUS, buyValue, isUpgrade, upgradeCost } from '../systems/loot';
import { BAG_SIZE } from '../systems/run';
import { STAT_INFO, STAT_KEYS, gearScore, itemStats, type StatKey } from '../systems/stats';
import type { World } from '../systems/world';
import { h, icon, slotIcon } from './dom';

export type Tab = 'gear' | 'talents' | 'trade';
const fmt = (k: StatKey, v: number) => `${v > 0 ? '+' : ''}${Math.abs(v) >= 10 ? Math.round(v) : Math.round(v * 10) / 10}${STAT_INFO[k].suffix}`;
const SHEET: StatKey[] = ['hp', 'armor', 'crit', 'critDmg', 'haste', 'cdr', 'leech', 'regen', 'move', 'gold', 'thorns'];

/** Character window: gear, talents and, next to the merchant, trading and smithing. */
export class Panel {
  readonly el = h('div.panel', { hidden: true, role: 'dialog' });
  private tab: Tab = 'gear';
  private selected: Item | null = null;
  private w: World | null = null;
  private atMerchant = false;

  constructor(private readonly onClose: () => void) {}
  get open() { return !this.el.hidden; }

  show(w: World, tab: Tab, atMerchant: boolean) {
    this.w = w;
    this.atMerchant = atMerchant;
    this.tab = tab;
    this.selected = null;
    this.el.hidden = false;
    this.render();
  }
  hide() { this.el.hidden = true; }

  private act(ok: boolean, sound: 'equip' | 'coin' | 'level' = 'equip') {
    this.w!.audio.play(ok ? sound : 'deny');
    if (ok) this.w!.player.refresh();
    this.render();
  }

  private render() {
    const w = this.w!, tabs: [Tab, string][] = [['gear', 'Gear'], ['talents', w.run.points ? `Talents (${w.run.points})` : 'Talents']];
    if (this.atMerchant) tabs.unshift(['trade', 'Trade']);
    const body = { gear: () => this.gear(), talents: () => this.talents(), trade: () => this.trade() }[this.tab]();
    this.el.replaceChildren(h('div.window',
      h('header', h('div.tabs', { role: 'tablist' }, ...tabs.map(([id, label]) => h('button', { role: 'tab', 'aria-selected': String(id === this.tab), onclick: () => { this.tab = id; this.selected = null; w.audio.play('click'); this.render(); } }, label))),
        h('span.purse', icon('coin', 18), String(w.run.gold)), h('button.close', { onclick: () => this.onClose(), 'aria-label': 'Close' }, icon('close', 20))),
      h(`section.${this.tab}`, ...body)));
  }

  private cell(item: Item | undefined, slot?: string, action?: () => void): HTMLElement {
    const cls = this.w!.run.cls;
    if (!item) return h('div.cell.empty', slot ? icon(slotIcon(slot, cls), 26) : null);
    const better = !slot && isUpgrade(item, this.w!.run.gear[item.slot]);
    return h(`button.cell${item === this.selected ? '.on' : ''}`, {
      style: `--rarity:${RARITY[item.rarity].color}`, 'aria-label': `${item.name}, ${RARITY[item.rarity].label}`,
      onclick: () => { this.selected = item; this.w!.audio.play('click'); this.render(); }, ondblclick: action,
    }, icon(slotIcon(item.slot, cls), 28), better ? h('span.up') : null, item.plus ? h('small', `+${item.plus}`) : null);
  }

  private bag(): HTMLElement {
    const run = this.w!.run;
    const list = [...run.bag].sort((a, b) => RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity) || gearScore(b) - gearScore(a));
    const junk = run.bag.filter((i) => RARITIES.indexOf(i.rarity) <= 1 && !isUpgrade(i, run.gear[i.slot]));
    return h('div.bag', h('h3', 'Bag', h('small', `${run.bag.length} of ${BAG_SIZE}`)),
      h('div.grid', ...list.map((i) => this.cell(i, undefined, () => this.act(equip(run, i)))), ...Array.from({ length: BAG_SIZE - list.length }, () => this.cell(undefined))),
      junk.length ? h('button.quiet', { onclick: () => { junk.forEach((i) => sell(run, i, this.atMerchant)); this.selected = null; this.act(true, 'coin'); } }, `${this.atMerchant ? 'Sell' : 'Scrap'} ${junk.length} weak item${junk.length > 1 ? 's' : ''} for ${junk.reduce((a, i) => a + saleValue(i, this.atMerchant), 0)} gold`) : null);
  }

  private gear(): HTMLElement[] {
    const { run, player } = this.w!, s = player.stats;
    return [
      h('div.doll', h('h3', player.def.name, h('small', `Level ${run.level}`)),
        h('div.worn', ...SLOTS.map((slot) => h('div', this.cell(run.gear[slot], slot, () => this.act(unequip(run, slot))), h('span', slot === 'chest' ? 'Body' : slot[0].toUpperCase() + slot.slice(1))))),
        h('dl', h('dt', 'Damage per hit'), h('dd', String(Math.round(player.damage))), ...SHEET.filter((k) => Math.round(s[k] * 10) !== 0).flatMap((k) => [h('dt', STAT_INFO[k].label), h('dd', fmt(k, s[k]).replace('+', ''))]))),
      this.bag(), this.details(),
    ];
  }

  private details(price?: number): HTMLElement {
    const item = this.selected, run = this.w!.run;
    if (!item) return h('div.details.hint', h('p', this.tab === 'trade' ? 'Pick something to buy, or one of your own pieces to improve.' : 'Pick an item to compare it with what you wear. Double-click to equip it.'));
    const worn = run.gear[item.slot], isWorn = worn === item, inBag = run.bag.includes(item);
    const mine = itemStats(item), theirs = worn && !isWorn ? itemStats(worn) : {};
    const rows = STAT_KEYS.filter((k) => mine[k] || theirs[k]).map((k) => {
      const diff = (mine[k] ?? 0) - (theirs[k] ?? 0);
      return h('li', h('span', STAT_INFO[k].label), h('b', mine[k] ? fmt(k, mine[k]!) : 'none'), !isWorn && Math.abs(diff) > 0.05 ? h(`i.${diff > 0 ? 'gain' : 'loss'}`, fmt(k, diff)) : null);
    });
    const cost = upgradeCost(item);
    return h('div.details', { style: `--rarity:${RARITY[item.rarity].color}` },
      h('h3', item.name, item.plus ? ` +${item.plus}` : ''), h('p.kind', `${RARITY[item.rarity].label}, item level ${item.level}${isWorn ? ', equipped' : ''}`),
      h('ul', ...rows), item.power ? h('p.power', h('b', POWERS[item.power].name), ` ${POWERS[item.power].desc}`) : null,
      worn && !isWorn ? h('p.versus', `Compared with ${worn.name}`) : null,
      h('div.actions',
        price !== undefined ? h('button.primary', { disabled: run.gold < price || run.bag.length >= BAG_SIZE, onclick: () => { const ok = buy(run, this.w!.shop, item); this.act(ok, 'coin'); } }, `Buy for ${price}`) : null,
        inBag ? h('button.primary', { onclick: () => this.act(equip(run, item)) }, 'Equip') : null,
        isWorn && !this.atMerchant ? h('button', { onclick: () => this.act(unequip(run, item.slot)) }, 'Take off') : null,
        this.atMerchant && (isWorn || inBag) ? h('button', { disabled: item.plus >= MAX_PLUS || run.gold < cost, onclick: () => this.act(upgrade(run, item), 'level') }, item.plus >= MAX_PLUS ? 'Fully improved' : `Improve for ${cost}`) : null,
        inBag ? h('button', { onclick: () => { this.selected = null; this.act(sell(run, item, this.atMerchant), 'coin'); } }, `${this.atMerchant ? 'Sell' : 'Scrap'} for ${saleValue(item, this.atMerchant)}`) : null));
  }

  private trade(): HTMLElement[] {
    const { run, shop } = this.w!, potion = 30 + run.floor * 15;
    const stock = shop.includes(this.selected!) ? buyValue(this.selected!) : undefined;
    return [
      h('div.stock', h('h3', 'Ferren’s stock'), h('div.wares', ...shop.map((i) => h('div', this.cell(i, i.slot, () => this.act(buy(run, shop, i), 'coin')), h(`span${run.gold < buyValue(i) ? '.poor' : ''}`, icon('coin', 14), String(buyValue(i)))))),
        h('button', { disabled: run.gold < potion || run.potions >= 5, onclick: () => { run.gold -= potion; run.potions++; this.act(true, 'coin'); } }, run.potions >= 5 ? 'Potions full' : `Health potion for ${potion}`),
        h('h3', 'Improve what you wear'), h('div.wares.worn', ...SLOTS.filter((s) => run.gear[s]).map((s) => this.cell(run.gear[s], s)))),
      this.bag(), this.details(stock),
    ];
  }

  private talents(): HTMLElement[] {
    const { run } = this.w!, spent = spentPoints(run.talents), skills = CLASSES[run.cls].skills;
    const tiers = [...new Set(TALENTS.map((t) => t.needs))];
    return [h('div.tree',
      h('p', run.points ? `${run.points} point${run.points > 1 ? 's' : ''} to spend.` : 'You earn one point per level.', ` ${spent} spent.`),
      ...tiers.map((needs) => h(`div.tier${spent < needs ? '.shut' : ''}`, h('span.gate', needs ? `${needs} spent` : 'Open'), ...TALENTS.filter((t) => t.needs === needs).map((t) => {
        const rank = run.talents[t.id] ?? 0, skill = t.id in skills ? skills[t.id as SkillSlot] : null;
        return h(`button.talent${rank ? '.has' : ''}`, { disabled: !canLearn(t, run.talents, run.points), onclick: () => this.act(learn(run, t.id), 'level') },
          icon(skill ? skill.icon : t.icon, 30), h('div', h('strong', skill ? skill.name : t.name), h('span', skill ? '+20% damage, -8% cooldown' : t.desc)), h('div.ranks', ...Array.from({ length: t.max }, (_, i) => h(i < rank ? 'i.full' : 'i'))));
      }))),
      spent ? h('button.quiet', { disabled: run.gold < respecCost(run), onclick: () => this.act(respec(run), 'coin') }, `Reset talents for ${respecCost(run)} gold`) : null)];
  }
}
