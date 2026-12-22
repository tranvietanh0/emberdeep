import { describe, expect, it } from 'vitest';
import { FLOORS } from '../src/data/floors';
import { CELL, FLOOR, floorCount, generateDungeon, reachable } from '../src/world/dungeon';
import { Nav } from '../src/world/nav';

const SEEDS = Array.from({ length: 60 }, (_, i) => i * 977 + 13);

describe('dungeon generator', () => {
  it('lets the hero walk to every floor cell, on every floor and seed', () => {
    FLOORS.forEach((f, i) => SEEDS.forEach((seed) => {
      const d = generateDungeon(f, seed, i === FLOORS.length - 1);
      expect(reachable(d)).toBe(floorCount(d));
      for (const p of [d.start, d.exit, d.bossSpawn, d.merchant, ...d.chests, ...d.shrines, ...d.spawns]) {
        expect(d.cells[Math.round(p.z / CELL) * d.size + Math.round(p.x / CELL)]).toBe(FLOOR);
      }
    }));
  });

  it('never seals a route with props: a body can physically walk from the exit and chests to the start', () => {
    FLOORS.forEach((f, i) => SEEDS.slice(0, 25).forEach((seed) => {
      const d = generateDungeon(f, seed, i === FLOORS.length - 1);
      const nav = new Nav(d);
      d.props.filter((p) => p.radius).forEach((p) => nav.addObstacle({ x: p.x, z: p.z, r: p.radius }));
      nav.setGoal(d.start.x, d.start.z);
      for (const from of [d.exit, ...d.spawns, ...[...d.chests, ...d.shrines].map((c) => ({ x: c.x + 1.1, z: c.z + 1.1 }))]) {
        const p = { x: from.x, z: from.z }, way = { x: 0, z: 0 };
        for (let n = 0; n < 4000 && Math.hypot(p.x - d.start.x, p.z - d.start.z) > 3; n++) {
          nav.next(p.x, p.z, way);
          const a = Math.atan2(way.x - p.x, way.z - p.z) + (n % 40 > 30 ? 0.9 : 0);
          nav.move(p, Math.sin(a) * 0.12, Math.cos(a) * 0.12, 0.6, true);
        }
        expect(Math.hypot(p.x - d.start.x, p.z - d.start.z), `${f.name} seed ${seed}`).toBeLessThan(3.01);
      }
    }));
  }, 20000);

  it('is deterministic', () => {
    expect(generateDungeon(FLOORS[3], 42, false)).toEqual(generateDungeon(FLOORS[3], 42, false));
  });
});
