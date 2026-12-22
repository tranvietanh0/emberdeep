import { Rng } from '../core/rng';
import type { FloorDef } from '../data/floors';
import type { EliteId, EnemyId } from '../data/enemies';
import { ELITE_IDS } from '../data/enemies';

/** World units per grid cell. Matches the 4x4 floor tiles of the art kit. */
export const CELL = 4;
export const VOID = 0, FLOOR = 1, LAVA = 2;

export type RoomKind = 'start' | 'combat' | 'treasure' | 'shrine' | 'boss';
export interface Room { id: number; x: number; z: number; w: number; h: number; kind: RoomKind }
export interface Prop { kind: string; x: number; z: number; rot: number; radius: number; breakable?: boolean; y?: number; scale?: number }
export interface Spawn { enemy: EnemyId; x: number; z: number; room: number; elite?: EliteId; dormant: boolean }
export interface Point { x: number; z: number }

export interface Dungeon {
  size: number;
  cells: Uint8Array;
  roomAt: Int8Array;
  rooms: Room[];
  start: Point;
  exit: Point;
  bossSpawn: Point;
  merchant: Point;
  shrines: Point[];
  chests: (Point & { gold: boolean; rot: number })[];
  torches: (Point & { rot: number })[];
  spikes: Point[];
  props: Prop[];
  spawns: Spawn[];
}

const SIZE = 38;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
export const roomCenter = (r: Room): Point => ({ x: (r.x + (r.w - 1) / 2) * CELL, z: (r.z + (r.h - 1) / 2) * CELL });

/** Generates a floor. Pure and deterministic: no rendering, no globals. */
export function generateDungeon(floor: FloorDef, seed: number, isLast: boolean): Dungeon {
  for (let attempt = 0; attempt < 60; attempt++) {
    const rooms = placeRooms(new Rng(seed + attempt * 7919), floor.rooms, isLast);
    if (rooms) return build(new Rng(seed + attempt * 7919 + 1), floor, rooms, isLast);
  }
  throw new Error(`Could not lay out floor "${floor.name}" with seed ${seed}`);
}

function placeRooms(rng: Rng, count: number, isLast: boolean): Room[] | null {
  const rooms: Room[] = [];
  const flipX = rng.chance(0.5), flipZ = rng.chance(0.5);
  const bossSize = isLast ? 9 : 7;
  const corner = (s: number, flip: boolean) => (flip ? SIZE - s - 2 : 2);
  rooms.push({ id: 0, x: corner(5, flipX), z: corner(5, flipZ), w: 5, h: 5, kind: 'start' });
  rooms.push({ id: 1, x: corner(bossSize, !flipX), z: corner(bossSize, !flipZ), w: bossSize, h: bossSize, kind: 'boss' });
  for (let tries = 0; tries < 500 && rooms.length < count + 1; tries++) {
    const w = rng.int(5, 7), h = rng.int(5, 7);
    const x = rng.int(2, SIZE - w - 2), z = rng.int(2, SIZE - h - 2);
    const clear = rooms.every((r) => x + w + 2 <= r.x || r.x + r.w + 2 <= x || z + h + 2 <= r.z || r.z + r.h + 2 <= z);
    if (clear) rooms.push({ id: rooms.length, x, z, w, h, kind: 'combat' });
  }
  return rooms.length === count + 1 ? rooms : null;
}

function build(rng: Rng, floor: FloorDef, rooms: Room[], isLast: boolean): Dungeon {
  const cells = new Uint8Array(SIZE * SIZE);
  const roomAt = new Int8Array(SIZE * SIZE).fill(-1);
  const at = (x: number, z: number) => z * SIZE + x;
  const get = (x: number, z: number) => (x < 0 || z < 0 || x >= SIZE || z >= SIZE ? VOID : cells[at(x, z)]);
  for (const r of rooms) for (let z = r.z; z < r.z + r.h; z++) for (let x = r.x; x < r.x + r.w; x++) {
    cells[at(x, z)] = FLOOR; roomAt[at(x, z)] = r.id;
  }

  // Connect: spanning tree over every normal room, then hang the boss room off its nearest neighbour.
  const mid = (r: Room) => [Math.floor(r.x + r.w / 2), Math.floor(r.z + r.h / 2)] as const;
  const gap = (a: Room, b: Room) => Math.abs(mid(a)[0] - mid(b)[0]) + Math.abs(mid(a)[1] - mid(b)[1]);
  const carve = (a: Room, b: Room) => {
    let [x, z] = mid(a);
    const [tx, tz] = mid(b);
    const dig = () => { if (!cells[at(x, z)]) cells[at(x, z)] = FLOOR; };
    const alongX = () => { while (x !== tx) { x += Math.sign(tx - x); dig(); } };
    const alongZ = () => { while (z !== tz) { z += Math.sign(tz - z); dig(); } };
    if (rng.chance(0.5)) { alongX(); alongZ(); } else { alongZ(); alongX(); }
  };
  const normal = rooms.filter((r) => r.kind !== 'boss');
  const joined = [normal[0]], open = normal.slice(1);
  while (open.length) {
    let best: [Room, Room] = [joined[0], open[0]];
    for (const a of joined) for (const b of open) if (gap(a, b) < gap(...best)) best = [a, b];
    carve(...best);
    joined.push(best[1]);
    open.splice(open.indexOf(best[1]), 1);
  }
  carve(rng.pick(normal.slice(1)), rng.pick(normal.slice(1)));
  const boss = rooms[1], start = rooms[0];
  carve(normal.slice(1).reduce((a, b) => (gap(b, boss) < gap(a, boss) ? b : a)), boss);

  const side = rng.shuffle(rooms.filter((r) => r.kind === 'combat'));
  side[0].kind = 'treasure';
  side[1].kind = 'shrine';

  const d: Dungeon = {
    size: SIZE, cells, roomAt, rooms, start: roomCenter(start), exit: { x: 0, z: 0 }, bossSpawn: roomCenter(boss),
    merchant: { x: (start.x + 1) * CELL, z: (start.z + 1) * CELL }, shrines: [], chests: [], torches: [], spikes: [], props: [], spawns: [],
  };
  d.exit = { x: d.bossSpawn.x, z: (boss.z + 1) * CELL };

  /** Cells next to a corridor mouth stay empty so props can never seal a room. */
  const nearDoor = (x: number, z: number) => {
    const id = roomAt[at(x, z)];
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (get(x + dx, z + dz) !== VOID && roomAt[at(x + dx, z + dz)] !== id) return true;
    }
    return false;
  };
  const used = new Set<number>();
  const mark = (p: Point) => used.add(at(Math.round(p.x / CELL), Math.round(p.z / CELL)));
  [d.start, d.exit, d.merchant, d.bossSpawn].forEach(mark);

  if (floor.hazard === 'lava') pourLava(rng, d, nearDoor, used);
  for (const r of rooms) {
    const c = roomCenter(r);
    if (r.kind === 'treasure') { d.chests.push({ ...c, gold: true, rot: Math.PI / 4 }); mark(c); }
    if (r.kind === 'shrine') { d.shrines.push(c); mark(c); }
    decorate(rng, d, r, floor, nearDoor, used);
  }
  keepRoutesOpen(d);
  placeTorches(d, get);
  populate(rng, d, floor, isLast);
  return d;
}

function pourLava(rng: Rng, d: Dungeon, nearDoor: (x: number, z: number) => boolean, used: Set<number>) {
  for (const r of d.rooms) {
    if (r.kind === 'start') continue;
    const pools = r.kind === 'boss' ? 4 : rng.int(1, 3);
    for (let i = 0; i < pools; i++) {
      let x = rng.int(r.x, r.x + r.w - 1), z = rng.int(r.z, r.z + r.h - 1);
      for (let n = rng.int(1, 3); n > 0; n--) {
        const k = z * d.size + x;
        const centre = Math.abs(x - (r.x + (r.w - 1) / 2)) + Math.abs(z - (r.z + (r.h - 1) / 2)) < 2.1;
        if (d.roomAt[k] === r.id && !centre && !used.has(k) && !nearDoor(x, z)) {
          d.cells[k] = LAVA;
          if (reachable(d) < floorCount(d)) d.cells[k] = FLOOR; else used.add(k);
        }
        const [dx, dz] = rng.pick(DIRS);
        x += dx; z += dz;
      }
    }
  }
}

export const floorCount = (d: Dungeon) => d.cells.reduce((a, c) => a + (c === FLOOR ? 1 : 0), 0);

const cellOf = (d: Dungeon, p: Point) => Math.round(p.z / CELL) * d.size + Math.round(p.x / CELL);

/** True when an obstacle covers the middle of its cell, so nothing can path straight through it. */
export const coversCell = (x: number, z: number, r: number) =>
  Math.hypot(x - Math.round(x / CELL) * CELL, z - Math.round(z / CELL) * CELL) < r + 0.55;

/** Drops any prop that would cut a free cell off from the start, or box in a chest or shrine. */
function keepRoutesOpen(d: Dungeon) {
  const fixed = [...d.chests, ...d.shrines, d.merchant].map((p) => cellOf(d, p));
  const blocked = new Set(fixed);
  const approachable = () => fixed.every((c) => DIRS.some(([dx, dz]) => { const n = c + dz * d.size + dx; return d.cells[n] === FLOOR && !blocked.has(n); }));
  const total = floorCount(d);
  d.props = d.props.filter((p) => {
    if (!p.radius || !coversCell(p.x, p.z, p.radius)) return true;
    const cell = cellOf(d, p);
    if (blocked.has(cell)) return true;
    blocked.add(cell);
    if (reachable(d, blocked) === total - blocked.size && approachable()) return true;
    blocked.delete(cell);
    return false;
  });
}

/** Number of floor cells that can be walked to from the start without touching lava. */
export function reachable(d: Dungeon, blocked?: Set<number>): number {
  const first = cellOf(d, d.start);
  const seen = new Set([first]);
  const queue = [first];
  for (let i = 0; i < queue.length; i++) for (const [dx, dz] of DIRS) {
    const n = queue[i] + dz * d.size + dx;
    if (d.cells[n] === FLOOR && !seen.has(n) && !blocked?.has(n)) { seen.add(n); queue.push(n); }
  }
  return seen.size;
}

const CLUTTER: [string, number, boolean][] = [
  ['barrel_large', 0.95, true], ['barrel_small_stack', 0.85, true], ['box_large', 0.9, true], ['crates_stacked', 1.15, true],
  ['keg_decorated', 1.3, false], ['trunk_large_A', 0.8, true], ['barrel_large_decorated', 0.95, true], ['table_small_decorated_B', 0.6, false],
  ['table_medium_tablecloth_decorated_B', 1.05, false], ['box_stacked', 1.6, false], ['coin_stack_medium', 0, false], ['candle_triple', 0, false],
];

function decorate(rng: Rng, d: Dungeon, r: Room, floor: FloorDef, nearDoor: (x: number, z: number) => boolean, used: Set<number>) {
  const key = (x: number, z: number) => z * d.size + x;
  // Free-standing pillars, mirrored so rooms read as built rather than scattered.
  if (r.w >= 6 && r.h >= 6) {
    // In a 6-cell room an inset of 2 would fence in whatever stands at the centre.
    const inset = r.kind !== 'boss' && r.w >= 7 && r.h >= 7 ? rng.pick([1, 2]) : 1;
    for (const [x, z] of [[r.x + inset, r.z + inset], [r.x + r.w - 1 - inset, r.z + inset], [r.x + inset, r.z + r.h - 1 - inset], [r.x + r.w - 1 - inset, r.z + r.h - 1 - inset]]) {
      if (used.has(key(x, z)) || d.cells[key(x, z)] !== FLOOR) continue;
      used.add(key(x, z));
      d.props.push({ kind: r.kind === 'boss' ? 'pillar_decorated' : 'pillar', x: x * CELL, z: z * CELL, rot: Math.PI / 4, radius: 1.05 });
    }
  }
  if (r.kind === 'start') {
    d.props.push({ kind: 'table_long_decorated_A', x: (r.x + r.w - 2) * CELL, z: r.z * CELL - 0.2, rot: Math.PI / 2, radius: 1.5 });
    used.add(key(r.x + r.w - 2, r.z));
  }
  for (let z = r.z; z < r.z + r.h; z++) for (let x = r.x; x < r.x + r.w; x++) {
    const k = key(x, z);
    if (used.has(k) || d.cells[k] !== FLOOR || nearDoor(x, z)) continue;
    const north = z === r.z, west = x === r.x, south = z === r.z + r.h - 1, east = x === r.x + r.w - 1;
    if ((north || west || south || east) && rng.chance(r.kind === 'boss' ? 0.22 : 0.42)) {
      const [kind, radius, breakable] = rng.weighted(CLUTTER.map((c, i) => [c, i > 8 ? 0.6 : 1] as const));
      if (kind === 'box_stacked' && (south || east)) continue;
      const push = 1.35 - radius * 0.75;
      d.props.push({
        kind, radius, breakable, rot: rng.pick([0, 1, 2, 3]) * Math.PI / 2 + rng.range(-0.15, 0.15),
        x: x * CELL + (west ? -push : east ? push : rng.range(-0.8, 0.8)), z: z * CELL + (north ? -push : south ? push : rng.range(-0.8, 0.8)),
      });
      used.add(k);
    } else if (floor.hazard === 'spikes' && r.kind !== 'start' && r.kind !== 'boss' && rng.chance(0.07)) {
      d.spikes.push({ x: x * CELL, z: z * CELL });
      used.add(k);
    } else if (r.kind === 'combat' && d.chests.length < 4 && !north && !west && rng.chance(0.03)) {
      d.chests.push({ x: x * CELL, z: z * CELL, gold: false, rot: rng.pick([0, Math.PI / 2]) });
      used.add(k);
    }
  }
}

/** Torches hang on far walls only: those are the ones the camera sees. */
function placeTorches(d: Dungeon, get: (x: number, z: number) => number) {
  for (let z = 0; z < d.size; z++) for (let x = 0; x < d.size; x++) {
    if (get(x, z) !== FLOOR) continue;
    const step = d.roomAt[z * d.size + x] >= 0 ? 2 : 4;
    if (!get(x, z - 1) && x % step === 0) d.torches.push({ x: x * CELL, z: z * CELL - CELL / 2 + 0.5, rot: 0 });
    if (!get(x - 1, z) && z % step === 0) d.torches.push({ x: x * CELL - CELL / 2 + 0.5, z: z * CELL, rot: Math.PI / 2 });
  }
}

function populate(rng: Rng, d: Dungeon, floor: FloorDef, isLast: boolean) {
  for (const r of d.rooms) {
    if (r.kind === 'start' || r.kind === 'boss') continue;
    const free: Point[] = [];
    for (let z = r.z; z < r.z + r.h; z++) for (let x = r.x; x < r.x + r.w; x++) {
      const p = { x: x * CELL, z: z * CELL };
      const taken = [...d.props, ...d.chests, ...d.shrines, ...d.spikes].some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 2.2);
      if (d.cells[z * d.size + x] === FLOOR && !taken) free.push(p);
    }
    rng.shuffle(free);
    const count = Math.min(free.length, Math.max(3, Math.min(9, Math.round(r.w * r.h * 0.13 * floor.density))));
    const eliteAt = r.kind === 'treasure' || rng.chance(isLast ? 0.6 : 0.3) ? 0 : -1;
    let callers = 0;
    for (let i = 0; i < count; i++) {
      let enemy = rng.weighted(floor.enemies);
      if (enemy === 'bonecaller' && ++callers > 1) enemy = floor.enemies[0][0];
      const elite = i === eliteAt && enemy !== 'cinderling' ? rng.pick(ELITE_IDS) : undefined;
      d.spawns.push({ enemy, room: r.id, elite, dormant: rng.chance(0.4), x: free[i].x + rng.range(-1, 1), z: free[i].z + rng.range(-1, 1) });
    }
  }
}
