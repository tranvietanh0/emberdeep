import type { SkillSlot } from '../data/classes';

/** What the player wants to do this step. Keyboard, touch and the autopilot all produce the same thing. */
export interface Intent {
  moveX: number;
  moveZ: number;
  aimX: number;
  aimZ: number;
  attack: boolean;
  dodge: boolean;
  skill: SkillSlot | null;
  potion: boolean;
  interact: boolean;
}
export const idleIntent = (): Intent => ({ moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, attack: false, dodge: false, skill: null, potion: false, interact: false });
