import { CELL, FLOOR, VOID, coversCell, type Dungeon, type Point } from './dungeon';

export interface Obstacle { x: number; z: number; r: number }

const WALL_INSET = 0.5;
const UNREACHED = 32767;

/** Collision, line of sight and pathfinding on the dungeon grid. */
export class Nav {
  readonly size: number;
  private readonly cells: Uint8Array;
  private readonly obstacles = new Map<number, Obstacle[]>();
  private readonly dist: Int16Array;
  private readonly queue: Int32Array;
  private goal = -1;

  constructor(d: Dungeon) {
    this.size = d.size;
    this.cells = d.cells;
    this.dist = new Int16Array(d.cells.length).fill(UNREACHED);
    this.queue = new Int32Array(d.cells.length);
  }

  cellIndex(x: number, z: number): number {
    const cx = Math.round(x / CELL), cz = Math.round(z / CELL);
    return cx < 0 || cz < 0 || cx >= this.size || cz >= this.size ? -1 : cz * this.size + cx;
  }
  cellAt(x: number, z: number): number { const i = this.cellIndex(x, z); return i < 0 ? VOID : this.cells[i]; }

  addObstacle(o: Obstacle) {
    const i = this.cellIndex(o.x, o.z);
    const list = this.obstacles.get(i);
    if (list) list.push(o); else this.obstacles.set(i, [o]);
    this.goal = -1;
  }
  removeObstacle(o: Obstacle) {
    const list = this.obstacles.get(this.cellIndex(o.x, o.z));
    if (list) list.splice(list.indexOf(o), 1);
    this.goal = -1;
  }

  /** A prop covers the middle of this cell, so paths should go around it. */
  private cluttered(i: number): boolean {
    return (this.obstacles.get(i) ?? []).some((o) => coversCell(o.x, o.z, o.r));
  }

  /** Moves a circle, sliding along walls and props. `avoidLava` also treats lava as solid. */
  move(p: Point, dx: number, dz: number, r: number, avoidLava: boolean) {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.4));
    for (let i = 0; i < steps; i++) {
      p.x += dx / steps;
      p.z += dz / steps;
      this.resolve(p, r, avoidLava);
    }
  }

  private resolve(p: Point, r: number, avoidLava: boolean) {
    const cx = Math.round(p.x / CELL), cz = Math.round(p.z / CELL);
    for (let pass = 0; pass < 2; pass++) for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
      const x = cx + ox, z = cz + oz;
      const inside = x >= 0 && z >= 0 && x < this.size && z < this.size;
      const cell = inside ? this.cells[z * this.size + x] : VOID;
      if (cell === VOID) pushOutOfBox(p, r, x * CELL, z * CELL, CELL / 2 + WALL_INSET);
      else if (avoidLava && cell !== FLOOR) pushOutOfBox(p, r * 0.5, x * CELL, z * CELL, CELL / 2);
      if (!inside) continue;
      for (const o of this.obstacles.get(z * this.size + x) ?? []) {
        const ex = p.x - o.x, ez = p.z - o.z, min = r + o.r, len = Math.hypot(ex, ez);
        if (len < min && len > 1e-5) { p.x = o.x + (ex / len) * min; p.z = o.z + (ez / len) * min; }
      }
    }
  }

  /** True when nothing solid sits between two points. */
  clear(ax: number, az: number, bx: number, bz: number, avoidLava = false): boolean {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8);
    for (let i = 1; i < n; i++) {
      const c = this.cellAt(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n);
      if (c === VOID || (avoidLava && c !== FLOOR)) return false;
    }
    return true;
  }

  /** Rebuilds the flow field toward a point. Cheap no-op while the target stays in its cell. */
  setGoal(x: number, z: number) {
    const goal = this.cellIndex(x, z);
    if (goal === this.goal || goal < 0) return;
    this.goal = goal;
    this.dist.fill(UNREACHED);
    this.dist[goal] = 0;
    let head = 0, tail = 0;
    this.queue[tail++] = goal;
    while (head < tail) {
      const i = this.queue[head++];
      for (const n of [i + 1, i - 1, i + this.size, i - this.size]) {
        if (this.cells[n] === FLOOR && this.dist[n] === UNREACHED && !this.cluttered(n)) { this.dist[n] = this.dist[i] + 1; this.queue[tail++] = n; }
      }
    }
  }

  /** Walking distance to the goal in cells. */
  distance(x: number, z: number): number { const i = this.cellIndex(x, z); return i < 0 ? UNREACHED : this.dist[i]; }

  /** Next waypoint toward the goal set by `setGoal`. */
  next(x: number, z: number, out: Point): Point {
    const i = this.cellIndex(x, z);
    let best = i;
    for (const n of [i + 1, i - 1, i + this.size, i - this.size]) if (this.dist[n] < this.dist[best]) best = n;
    out.x = (best % this.size) * CELL;
    out.z = Math.floor(best / this.size) * CELL;
    return out;
  }
}

function pushOutOfBox(p: Point, r: number, bx: number, bz: number, half: number) {
  const nx = Math.max(bx - half, Math.min(p.x, bx + half)), nz = Math.max(bz - half, Math.min(p.z, bz + half));
  const dx = p.x - nx, dz = p.z - nz, d = Math.hypot(dx, dz);
  if (d >= r) return;
  if (d > 1e-5) { p.x = nx + (dx / d) * r; p.z = nz + (dz / d) * r; return; }
  const ex = p.x - bx, ez = p.z - bz;
  if (Math.abs(ex) > Math.abs(ez)) p.x = bx + Math.sign(ex || 1) * (half + r); else p.z = bz + Math.sign(ez || 1) * (half + r);
}
