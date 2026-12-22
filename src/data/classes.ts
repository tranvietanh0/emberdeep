import type { Element } from './elements';

export type ClassId = 'knight' | 'barbarian' | 'rogue' | 'mage';
export type SkillKind =
  | 'melee' | 'bolt' | 'rush' | 'whirl' | 'nova' | 'leap' | 'buff' | 'fan' | 'blink' | 'rain' | 'chain' | 'meteor';
export type SkillSlot = 'q' | 'e' | 'r';

export interface SkillDef {
  name: string;
  icon: string;
  kind: SkillKind;
  desc: string;
  element: Element;
  /** Damage as a multiple of the hero's attack damage. */
  mult: number;
  cooldown: number;
  unlock: number;
  clip: string;
  /** Length of the action in seconds, before haste. */
  time: number;
  radius?: number;
  range?: number;
  count?: number;
  duration?: number;
  heal?: number;
}

export interface ClassDef {
  id: ClassId;
  name: string;
  role: string;
  blurb: string;
  model: string;
  /** Mesh names inside the model that stay visible (all other handheld props are hidden). */
  gear: string[];
  handheld: string[];
  idle: string;
  run: string;
  hp: number;
  hpPerLevel: number;
  damage: number;
  armor: number;
  crit: number;
  speed: number;
  weapon: string;
  offhand: string;
  basic: Omit<SkillDef, 'cooldown' | 'unlock' | 'desc' | 'icon' | 'name'> & { combo: string[]; arc?: number };
  skills: Record<SkillSlot, SkillDef>;
}

export const CLASSES: Record<ClassId, ClassDef> = {
  knight: {
    id: 'knight', name: 'Knight', role: 'Durable melee', model: 'knight',
    blurb: 'Holds the line. Heavy armour, a stunning charge, and light that heals.',
    gear: ['1H_Sword', 'Badge_Shield', 'Knight_Helmet', 'Knight_Cape'],
    handheld: ['1H_Sword_Offhand', 'Badge_Shield', 'Rectangle_Shield', 'Round_Shield', 'Spike_Shield', '1H_Sword', '2H_Sword'],
    idle: 'Idle', run: 'Running_A',
    hp: 150, hpPerLevel: 20, damage: 11, armor: 18, crit: 5, speed: 7.2, weapon: 'Sword', offhand: 'Shield',
    basic: {
      kind: 'melee', element: 'phys', mult: 1, clip: '1H_Melee_Attack_Slice_Diagonal', time: 0.5, range: 3.3, arc: 2.3,
      combo: ['1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Slice_Horizontal', '1H_Melee_Attack_Chop'],
    },
    skills: {
      q: { name: 'Shield Rush', icon: 'rush', kind: 'rush', element: 'phys', mult: 1.8, cooldown: 6, unlock: 1, clip: 'Block_Attack', time: 0.38, range: 9, radius: 2.4, duration: 1.6, desc: 'Charge forward, stunning everything you hit.' },
      e: { name: 'Steel Cyclone', icon: 'whirl', kind: 'whirl', element: 'phys', mult: 0.7, cooldown: 9, unlock: 3, clip: '2H_Melee_Attack_Spinning', time: 1.8, radius: 3.8, count: 7, desc: 'Spin through the crowd. You can move while spinning.' },
      r: { name: 'Judgement', icon: 'holy', kind: 'nova', element: 'holy', mult: 4.6, cooldown: 22, unlock: 6, clip: 'Spellcast_Raise', time: 0.9, radius: 8, heal: 0.3, duration: 1.2, desc: 'Call down a wave of light that burns foes and restores 30% health.' },
    },
  },
  barbarian: {
    id: 'barbarian', name: 'Barbarian', role: 'Heavy melee', model: 'barbarian',
    blurb: 'Slow, wide, brutal swings. Leaps into the pack and gets angrier from there.',
    gear: ['2H_Axe', 'Barbarian_Hat', 'Barbarian_Cape'],
    handheld: ['1H_Axe_Offhand', 'Barbarian_Round_Shield', '1H_Axe', '2H_Axe', 'Mug'],
    idle: '2H_Melee_Idle', run: 'Running_A',
    hp: 135, hpPerLevel: 18, damage: 13, armor: 10, crit: 8, speed: 7.4, weapon: 'Greataxe', offhand: 'Trophy',
    basic: {
      kind: 'melee', element: 'phys', mult: 1.5, clip: '2H_Melee_Attack_Slice', time: 0.68, range: 3.9, arc: 2.9,
      combo: ['2H_Melee_Attack_Slice', '2H_Melee_Attack_Chop'],
    },
    skills: {
      q: { name: 'Skullfall', icon: 'leap', kind: 'leap', element: 'phys', mult: 2.6, cooldown: 7, unlock: 1, clip: '1H_Melee_Attack_Jump_Chop', time: 0.72, range: 11, radius: 4.4, duration: 0.8, desc: 'Leap to the cursor and crack the floor open.' },
      e: { name: 'Red Whirl', icon: 'whirl', kind: 'whirl', element: 'phys', mult: 0.8, cooldown: 10, unlock: 3, clip: '2H_Melee_Attack_Spinning', time: 2.4, radius: 4.2, count: 9, desc: 'A long spinning rampage. You can move while spinning.' },
      r: { name: 'Blood Rage', icon: 'rage', kind: 'buff', element: 'fire', mult: 0, cooldown: 24, unlock: 6, clip: 'Taunt', time: 0.7, duration: 9, desc: '+50% damage, +30% haste and 6% life steal for 9 seconds.' },
    },
  },
  rogue: {
    id: 'rogue', name: 'Ranger', role: 'Mobile ranged', model: 'rogue',
    blurb: 'Fast crossbow, faster feet. Crits often and is never where the axe lands.',
    gear: ['2H_Crossbow', 'Rogue_Cape'],
    handheld: ['Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Knife', 'Throwable'],
    idle: '2H_Ranged_Aiming', run: 'Running_A',
    hp: 110, hpPerLevel: 14, damage: 10, armor: 7, crit: 16, speed: 8, weapon: 'Crossbow', offhand: 'Quiver',
    basic: {
      kind: 'bolt', element: 'phys', mult: 0.95, clip: '2H_Ranged_Shoot', time: 0.4, range: 20, combo: ['2H_Ranged_Shoot'],
    },
    skills: {
      q: { name: 'Fan of Bolts', icon: 'fan', kind: 'fan', element: 'phys', mult: 0.9, cooldown: 5, unlock: 1, clip: '2H_Ranged_Shoot', time: 0.42, range: 15, count: 9, desc: 'Loose nine piercing bolts in a wide fan.' },
      e: { name: 'Shadowstep', icon: 'blink', kind: 'blink', element: 'poison', mult: 2.2, cooldown: 7, unlock: 3, clip: 'Dodge_Forward', time: 0.25, range: 9, radius: 4, desc: 'Vanish to the cursor and leave a bursting poison cloud behind.' },
      r: { name: 'Bolt Storm', icon: 'rain', kind: 'rain', element: 'storm', mult: 0.85, cooldown: 20, unlock: 6, clip: 'Throw', time: 0.6, radius: 5.5, count: 14, duration: 3.2, desc: 'Storm bolts hammer the target area for three seconds.' },
    },
  },
  mage: {
    id: 'mage', name: 'Mage', role: 'Area caster', model: 'mage',
    blurb: 'Fragile, and entirely fine with that. Freeze the room, then drop the sky on it.',
    gear: ['2H_Staff', 'Mage_Hat', 'Mage_Cape'],
    handheld: ['Spellbook', 'Spellbook_open', '1H_Wand', '2H_Staff'],
    idle: '2H_Melee_Idle', run: 'Running_A',
    hp: 100, hpPerLevel: 13, damage: 12, armor: 5, crit: 8, speed: 7.3, weapon: 'Staff', offhand: 'Tome',
    basic: {
      kind: 'bolt', element: 'fire', mult: 1.05, clip: 'Spellcast_Shoot', time: 0.5, range: 18, radius: 1.8, combo: ['Spellcast_Shoot'],
    },
    skills: {
      q: { name: 'Frost Nova', icon: 'frost', kind: 'nova', element: 'frost', mult: 1.5, cooldown: 8, unlock: 1, clip: 'Spellcast_Raise', time: 0.5, radius: 6, duration: 2.4, desc: 'Freeze everything around you solid.' },
      e: { name: 'Chain Lightning', icon: 'storm', kind: 'chain', element: 'storm', mult: 1.9, cooldown: 5, unlock: 3, clip: 'Spellcast_Shoot', time: 0.45, range: 14, count: 7, desc: 'Lightning that leaps between up to seven foes.' },
      r: { name: 'Meteor', icon: 'meteor', kind: 'meteor', element: 'fire', mult: 6.5, cooldown: 18, unlock: 6, clip: 'Spellcast_Long', time: 0.8, radius: 5.8, duration: 0.8, desc: 'Drop a burning rock on the cursor. Subtle it is not.' },
    },
  },
};

export const CLASS_IDS = Object.keys(CLASSES) as ClassId[];
export const SKILL_SLOTS: SkillSlot[] = ['q', 'e', 'r'];
