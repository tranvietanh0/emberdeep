export type Element = 'phys' | 'fire' | 'frost' | 'storm' | 'holy' | 'poison' | 'void';

export const ELEMENT_COLOR: Record<Element, number> = {
  phys: 0xffe9c4, fire: 0xff7a2e, frost: 0x7fd4ff, storm: 0xa9a2ff,
  holy: 0xffd977, poison: 0x9be15d, void: 0xc65bff,
};
