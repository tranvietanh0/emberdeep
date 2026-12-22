import { Group, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Projectiles } from '../src/entities/projectiles';
import type { World } from '../src/systems/world';

it('survives a boss dying to a shot while enemy shots are in the air', () => {
  const shots = new Projectiles(new Group());
  const boss = { dead: false, pos: new Vector3(0, 0, 3), radius: 1 };
  const world = {
    mobs: [boss], player: { dead: false, pos: new Vector3(50, 0, 50), radius: 0.6 }, nav: { cellAt: () => 1 },
    fx: { spawn() {}, burst() {} }, breakAt: () => false, hurtPlayer: () => false,
    strike: () => { boss.dead = true; shots.clearHostile(); },
  } as unknown as World;
  for (let i = 0; i < 6; i++) shots.spawn({ x: -20 - i, z: 0, angle: 0, speed: 1, radius: 0.4, life: 9, element: 'void', damage: 1 });
  shots.spawn({ x: 0, z: 0, angle: 0, speed: 20, radius: 0.3, life: 1, element: 'phys', damage: 1, friendly: true });
  for (let i = 0; i < 12; i++) shots.update(1 / 60, world);
  expect(boss.dead).toBe(true);
  expect(shots.live).toHaveLength(0);
});
