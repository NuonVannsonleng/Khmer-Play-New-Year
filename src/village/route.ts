import { EDGE } from './edge';
import { HOUSE, PORCH_Z, upstairs } from './house';
import { MAP_SOLIDS, pathDistance } from './map';
import { SPOT_LIST } from './spots';
import { level, pushOut, type Solid, SOLIDS } from './walk';

/**
 * The way on foot from anywhere to anywhere: round the houses, over the bridges, along the footpaths where there are some.
 * One square is one metre, and squares sit on whole metres so that the middle of every bridge is one of them.
 */
export type Point = [number, number];
const X0 = Math.ceil(EDGE.x0),
  Z0 = Math.ceil(EDGE.z0),
  W = Math.floor(EDGE.x1) - X0 + 1,
  H = Math.floor(EDGE.z1) - Z0 + 1,
  ROOM = 0.45;
/** what a step onto each square costs, 0 where nobody can stand */
let cost: Float32Array | null = null;
function grid() {
  if (cost) return cost;
  const c = new Float32Array(W * H).fill(-1),
    all: Solid[] = [
      ...SOLIDS,
      ...MAP_SOLIDS,
      ...SPOT_LIST.flatMap((s) => [
        { x: s.host[0], z: s.host[1], r: 0.4 },
        { x: s.sign[0], z: s.sign[1], r: 0.1 },
      ]),
    ];
  for (const s of all) {
    if (s.lens || !level(s, 0)) continue;
    const r = ('r' in s ? s.r : Math.hypot(s.hx, s.hz)) + ROOM;
    for (let j = Math.max(0, Math.ceil(s.z - r) - Z0); j <= Math.min(H - 1, Math.floor(s.z + r) - Z0); j++)
      for (let i = Math.max(0, Math.ceil(s.x - r) - X0); i <= Math.min(W - 1, Math.floor(s.x + r) - X0); i++)
        if (pushOut(s, i + X0, j + Z0, ROOM)) c[j * W + i] = 0;
  }
  for (let k = 0; k < c.length; k++)
    if (c[k]) {
      const d = pathDistance((k % W) + X0, Math.floor(k / W) + Z0);
      c[k] = d < 1.3 ? 1 : d < 2.4 ? 1.35 : 1.8;
    }
  return (cost = c);
}
const free = (c: Float32Array, x: number, z: number) => {
  const i0 = Math.round(x) - X0,
    j0 = Math.round(z) - Z0;
  let best = -1,
    bd = 1e9;
  for (let r = 0; r < 9 && best < 0; r++)
    for (let j = j0 - r; j <= j0 + r; j++)
      for (let i = i0 - r; i <= i0 + r; i++) {
        if (i < 0 || j < 0 || i >= W || j >= H || !c[j * W + i]) continue;
        const d = Math.hypot(i + X0 - x, j + Z0 - z);
        if (d < bd) {
          bd = d;
          best = j * W + i;
        }
      }
  return best;
};
/** From here to there, as points about a metre apart. Empty when there is no way. */
export function route(x: number, z: number, tx: number, tz: number, y = 0): Point[] {
  const c = grid(),
    lead: Point[] = [];
  if (upstairs(x, y, z)) {
    // down the steps first
    const sx = HOUSE.x + HOUSE.stairX;
    lead.push([x, z], [HOUSE.x + HOUSE.doorX, HOUSE.z + HOUSE.hz + 0.9], [sx, HOUSE.z + PORCH_Z]);
    x = sx;
    z = HOUSE.z + PORCH_Z + HOUSE.run + 0.8;
  }
  const a = free(c, x, z),
    b = free(c, tx, tz);
  if (a < 0 || b < 0) return [];
  const g = new Float32Array(W * H).fill(1e9),
    from = new Int32Array(W * H).fill(-1),
    bi = b % W,
    bj = Math.floor(b / W),
    far = (k: number) => Math.hypot((k % W) - bi, Math.floor(k / W) - bj),
    // a heap of [estimate, square]
    heap: [number, number][] = [[far(a), a]];
  const push = (v: [number, number]) => {
      let i = heap.push(v) - 1;
      while (i) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= v[0]) break;
        heap[i] = heap[p];
        i = p;
      }
      heap[i] = v;
    },
    pop = () => {
      const top = heap[0],
        v = heap.pop()!;
      if (heap.length) {
        let i = 0;
        for (;;) {
          let n = 2 * i + 1;
          if (n >= heap.length) break;
          if (n + 1 < heap.length && heap[n + 1][0] < heap[n][0]) n++;
          if (heap[n][0] >= v[0]) break;
          heap[i] = heap[n];
          i = n;
        }
        heap[i] = v;
      }
      return top;
    };
  g[a] = 0;
  while (heap.length) {
    const [f, k] = pop();
    if (k === b) break;
    if (f > g[k] + far(k) + 1e-3) continue;
    const i = k % W,
      j = Math.floor(k / W);
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if ((!di && !dj) || i + di < 0 || i + di >= W || j + dj < 0 || j + dj >= H) continue;
        const n = k + dj * W + di;
        if (!c[n] || (di && dj && (!c[k + di] || !c[k + dj * W]))) continue;
        const v = g[k] + Math.hypot(di, dj) * c[n];
        if (v < g[n] - 1e-4) {
          g[n] = v;
          from[n] = k;
          push([v + far(n), n]);
        }
      }
  }
  if (a !== b && from[b] < 0) return [];
  const out: Point[] = [];
  for (let k = b; k >= 0; k = from[k]) out.push([(k % W) + X0, Math.floor(k / W) + Z0]);
  out.reverse();
  out.push([tx, tz]);
  // round the corners off, without leaving free ground
  for (let n = 0; n < 2; n++)
    for (let i = 1; i < out.length - 1; i++)
      out[i] = [(out[i - 1][0] + out[i][0] * 2 + out[i + 1][0]) / 4, (out[i - 1][1] + out[i][1] * 2 + out[i + 1][1]) / 4];
  return [...lead, ...out];
}
export const lengthOf = (p: Point[], from = 0) => {
  let d = 0;
  for (let i = from + 1; i < p.length; i++) d += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return d;
};
/** Remembers the way to one place while you walk it, and finds a new one when you leave it. */
export class Way {
  points: Point[] = [];
  /** the nearest point of the way */ at = 0;
  /** metres still to walk */ left = 0;
  constructor(
    readonly x: number,
    readonly z: number,
  ) {}
  update(x: number, z: number, y = 0) {
    let best = -1,
      bd = 1e9;
    for (let i = this.at; i < Math.min(this.points.length, this.at + 30); i++) {
      const d = Math.hypot(this.points[i][0] - x, this.points[i][1] - z);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    if (best < 0 || bd > 5) {
      this.points = route(x, z, this.x, this.z, y);
      this.at = 0;
    } else this.at = best;
    this.left = this.points.length ? lengthOf(this.points, this.at) : Math.hypot(this.x - x, this.z - z);
  }
  /** a point this far ahead along the way */
  ahead(m: number): Point {
    let d = 0;
    for (let i = this.at + 1; i < this.points.length; i++) {
      d += Math.hypot(this.points[i][0] - this.points[i - 1][0], this.points[i][1] - this.points[i - 1][1]);
      if (d >= m) return this.points[i];
    }
    return [this.x, this.z];
  }
}
