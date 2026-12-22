type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

/** Tiny element builder: h('button.big', { onclick }, 'Play'). Text children are always escaped. */
export function h(tag: string, props: Props | Child = null, ...kids: (Child | Child[])[]): HTMLElement {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (props instanceof Node || typeof props === 'string') kids.unshift(props);
  else if (props) for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'style') el.style.cssText = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...kids.flat().filter((c): c is Node | string => !!c || c === ''));
  return el;
}

const P: Record<string, string> = {
  sword: 'M20 3 9 14M20 3l-1 5-8 8-3-3 8-8zM5 13l6 6M8 16l-4 4', axe: 'M6 21 16 5M12 4c4-2 8 0 9 5-3 0-5 1-7 4l-4-6zM10 6C7 5 4 6 3 10c3 0 4 1 5 3',
  crossbow: 'M4 20 17 7M7 5c5-2 10 3 12 12M7 5l12 12M17 7l4-4M17 7h4M17 7V3', staff: 'M5 21 15 8M18 3l3 3-3 3-3-3zM12 6l2-3M18 12l3-2',
  shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM12 7v10M8 11h8', trophy: 'M6 4c0 6 2 8 6 8s6-2 6-8M6 5H3c0 4 2 5 4 5M18 5h3c0 4-2 5-4 5M12 12v5M8 21h8l-1-4H9z',
  quiver: 'M8 9h8l-1 12H9zM10 9V3M14 9V3M8.500 5 10 3l1.500 2M12.500 5 14 3l1.500 2M9 14h6', tome: 'M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v14M15 10h2M7 10h2',
  helm: 'M5 20v-8c0-5 3-8 7-8s7 3 7 8v8h-5v-6h-4v6zM12 4v6M5 12h14', chest: 'M8 4 4 6l1 6 2-1v9h10v-9l2 1 1-6-4-2c-1 3-7 3-8 0zM12 9v11M9 14h6',
  boots: 'M8 3h6v10l6 3v4H8zM8 16h6M8 8h6', ring: 'M12 9a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM9 6l3-4 3 4-3 3z', amulet: 'M5 3c0 6 3 9 7 9s7-3 7-9M12 12l3 4-3 5-3-5z',
  rush: 'M3 7h9M2 12h8M3 17h9M13 5l7 7-7 7', whirl: 'M12 12c0-3 4-3 4 0 0 5-8 5-8 0 0-7 12-7 12 0 0 9-16 9-16 0C4 6 9 3 14 3', holy: 'M12 2v20M5 8h14M4 3l3 2M20 3l-3 2M4 14l3-2M20 14l-3-2',
  leap: 'M4 18c2-10 9-13 14-7M18 5v6h-6M3 21h18M9 21l2-3M16 21l-2-3', rage: 'M12 2c1 5 7 7 7 13a7 7 0 0 1-14 0c0-3 2-4 3-7 1 2 2 2 2 4 2-3 2-6 2-10z', fan: 'M12 21 12 4M12 21 5 6M12 21l7-15M12 21 3 12M12 21l9-9M10 6l2-3 2 3',
  blink: 'M5 20 12 4M12 20l7-16M3 9h4M2 14h4M17 12h5M16 17h4', rain: 'M6 3 4 9h3l-3 7M13 3l-2 7h3l-3 9M20 3l-2 6h3l-3 7M3 21h18', frost: 'M12 2v20M3 7l18 10M21 7 3 17M9 4l3 3 3-3M9 20l3-3 3 3M4 11l3-2-1-3M20 13l-3 2 1 3',
  storm: 'M14 2 5 13h6l-2 9 10-12h-6z', meteor: 'M9 21a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 9l8-7M15 12l7-5M10 7l3-5M8 14h.1M11 17h.1', heart: 'M12 20C4 14 3 10 4 7c2-4 6-3 8 0 2-3 6-4 8 0 1 3 0 7-8 13z',
  eye: 'M2 12c5-8 15-8 20 0-5 8-15 8-20 0zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', skull: 'M5 14C2 6 7 3 12 3s10 3 7 11l-3 2v4H8v-4zM9 10v2M15 10v2M11 20v-3M13 20v-3', potion: 'M9 3h6M10 3v6l-5 8c-1 3 0 4 2 4h10c2 0 3-1 2-4l-5-8V3M7 15h10',
  coin: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v8M9.500 10h5', bag: 'M6 8h12l2 13H4zM9 8c0-7 6-7 6 0', star: 'M12 2l3 7 7 .5-5.500 4.500 2 7L12 17l-6.500 4 2-7L2 9.500 9 9z', menu: 'M4 7h16M4 12h16M4 17h16', dodge: 'M13 4a2 2 0 1 0 .1 0M4 13l5-4 4 1 2 4 4 1M11 12l-3 4 3 5M8 16l-5 1', close: 'M5 5l14 14M19 5 5 19',
};

export function icon(name: string, size = 24): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  if (!P[name]) throw new Error(`No icon named "${name}"`);
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, String(v));
  path.setAttribute('d', P[name]);
  svg.append(path);
  return svg;
}
const OFFHAND: Record<string, string> = { knight: 'shield', barbarian: 'trophy', rogue: 'quiver', mage: 'tome' };
const WEAPON: Record<string, string> = { knight: 'sword', barbarian: 'axe', rogue: 'crossbow', mage: 'staff' };
export const slotIcon = (slot: string, cls: string) => (slot === 'weapon' ? WEAPON[cls] : slot === 'offhand' ? OFFHAND[cls] : slot);
