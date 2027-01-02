import { EDGE } from './edge';
import { TABLE } from './romvong';

/** Walking around the village: pure movement and collision, so it can be tested without a screen. */
interface Extent {
  x: number;
  z: number;
  /** the heights it fills. Without them it blocks at every height. */ y0?: number;
  y1?: number;
  /** the camera must not go through it */ tall?: boolean;
  /** only the camera notices it */ lens?: boolean;
}
export type Solid = (Extent & { r: number }) | (Extent & { hx: number; hz: number; yaw: number });
/** Something to stand on. Its height goes from a at the north edge to b at the south edge, so steps are a slope. */
export interface Floor {
  x: number;
  z: number;
  hx: number;
  hz: number;
  yaw: number;
  a: number;
  b: number;
}
/** A person's footprint and movement feel, in metres and seconds. */
export const WALK = {
  radius: 0.28,
  run: 5,
  accel: 24,
  air: 9,
  gravity: 15,
  jump: 5,
  buffer: 0.12,
  coyote: 0.1,
  step: 1 / 60,
  /** how high a step you simply walk up */ climb: 0.42,
  /** how tall a person is, for walking under things */ tall: 1.5,
} as const;

/** What blocks a person on the village green. Measured from the baked models with tools/footprint.ts. */
const rail = (x0: number, z0: number, x1: number, z1: number): Solid[] => [
  {
    x: (x0 + x1) / 2,
    z: (z0 + z1) / 2,
    hx: Math.abs(x1 - x0) / 2 + 0.07,
    hz: Math.abs(z1 - z0) / 2 + 0.07,
    yaw: 0,
    y1: 1.05,
  },
];
export const SOLIDS: Solid[] = [
  // the fruit table everyone dances around
  { x: TABLE.x, z: TABLE.z, r: TABLE.r, tall: true, y1: 2.3 },
  // the first house, its steps and the offering table
  { x: -8.57, z: -7.23, hx: 3.75, hz: 1.95, yaw: 0.42, tall: true },
  { x: -5.35, z: -6.3, r: 0.72 },
  { x: -5.1, z: -5.15, r: 0.62 },
  { x: -4.75, z: -4.4, r: 0.3 },
  // the stall, coconuts, basket, jars
  { x: 8.7, z: -4.4, hx: 1.65, hz: 1.0, yaw: -0.72, tall: true },
  { x: 7.4, z: -2.82, r: 0.5 },
  { x: 8.38, z: -2.35, r: 0.34 },
  { x: -8.9, z: -2.25, r: 0.48 },
  { x: -8.1, z: -2.75, r: 0.38 },
  { x: -9.75, z: -2.7, r: 0.42 },
  // benches, bicycle, poles
  { x: 2.9, z: -7.7, hx: 1.35, hz: 0.28, yaw: 0.05 },
  { x: -4.2, z: -8.2, hx: 1.35, hz: 0.28, yaw: 0.1 },
  { x: 5.6, z: -5.9, hx: 0.95, hz: 0.3, yaw: 0.25 },
  { x: -7.3, z: -2.3, r: 0.1 },
  { x: 7.3, z: -2.3, r: 0.1 },
  // trees and banana clumps
  { x: 5.9, z: -8.4, r: 0.5, tall: true },
  { x: 10.9, z: -7.6, r: 0.55, tall: true },
  { x: 12.6, z: 1.5, r: 0.6, tall: true },
  { x: -13.4, z: 0.5, r: 0.6, tall: true },
  { x: -11.3, z: -3.1, r: 0.45 },
  { x: -10.9, z: -1.9, r: 0.38 },
  { x: 9.9, z: -1.7, r: 0.4 },
  { x: 11.4, z: -3.9, r: 0.45 },
  // bushes
  { x: -7.2, z: -4.1, r: 0.42 },
  { x: 10.3, z: -5.6, r: 0.5 },
  { x: 6.9, z: -7.2, r: 0.42 },
  { x: -11.9, z: -2.3, r: 0.5 },
  { x: 12, z: -0.6, r: 0.5 },
  // the front half: second house, benches, jars, tree, plants
  { x: 9.15, z: 10.0, hx: 3.75, hz: 1.95, yaw: -2.42, tall: true },
  { x: 5.2, z: 12.9, r: 0.45 },
  { x: 5.9, z: 13.3, r: 0.36 },
  { x: -12.4, z: 4.6, r: 0.46 },
  { x: -12.5, z: 5.5, r: 0.36 },
  { x: -9.2, z: 12.6, hx: 1.35, hz: 0.28, yaw: 0.35 },
  { x: 4.0, z: 13.5, hx: 1.35, hz: 0.28, yaw: 0 },
  { x: -10.8, z: 11.6, r: 0.55, tall: true },
  { x: -12.3, z: 13.4, r: 0.45 },
  { x: -12.7, z: 2.6, r: 0.5 },
  { x: -2.6, z: 14.0, r: 0.42 },
  { x: 2.6, z: 14.0, r: 0.42 },
  { x: -6.6, z: 14.1, r: 0.45 },
  // the bamboo fence round it, open on all four sides
  ...rail(-13.2, 14.6, -1.75, 14.6),
  ...rail(1.75, 14.6, 13.2, 14.6),
  ...rail(-13.2, 1.9, -13.2, 6.1),
  ...rail(-13.2, 9.3, -13.2, 14.6),
  ...rail(13.2, 6.5, 13.2, 14.6),
  ...rail(-14.1, -10, -14.1, -1),
  ...rail(13, -10, 13, 0.3),
  ...rail(-14.1, -10, -1.9, -10),
  ...rail(0.9, -10, 13, -10),
];
/** Whether something at these feet, this tall, meets the solid's heights. */
export const level = (s: Solid, y: number, tall: number = WALK.tall) => y < (s.y1 ?? 1e9) - 0.05 && y + tall > (s.y0 ?? -1e9);
/** The height to stand on here, for feet at y: the highest floor that is not above a step up. */
export function groundAt(floors: Floor[], x: number, z: number, y: number) {
  let best = 0;
  for (const f of floors) {
    const dx = x - f.x,
      dz = z - f.z,
      c = Math.cos(f.yaw),
      n = Math.sin(f.yaw),
      lx = dx * c - dz * n,
      lz = dx * n + dz * c;
    if (Math.abs(lx) > f.hx || Math.abs(lz) > f.hz) continue;
    const h = f.a + ((f.b - f.a) * (lz + f.hz)) / (2 * f.hz);
    if (h > best && h <= y + WALK.climb) best = h;
  }
  return best;
}
/** Push a circle of radius `rad` out of one solid. Returns the corrected point, or null when they do not touch. */
export function pushOut(s: Solid, x: number, z: number, rad: number): [number, number] | null {
  const dx = x - s.x,
    dz = z - s.z;
  if ('r' in s) {
    const m = s.r + rad,
      d = Math.hypot(dx, dz);
    if (d >= m) return null;
    if (d < 1e-6) return [s.x + m, s.z];
    return [s.x + (dx / d) * m, s.z + (dz / d) * m];
  }
  const c = Math.cos(s.yaw),
    n = Math.sin(s.yaw),
    lx = dx * c - dz * n,
    lz = dx * n + dz * c,
    px = Math.max(-s.hx, Math.min(s.hx, lx)),
    pz = Math.max(-s.hz, Math.min(s.hz, lz));
  let ox = lx - px,
    oz = lz - pz;
  const d = Math.hypot(ox, oz);
  let fx: number, fz: number;
  if (d > 1e-6) {
    if (d >= rad) return null;
    ox *= rad / d;
    oz *= rad / d;
    fx = px + ox;
    fz = pz + oz;
  } else {
    // inside the box: leave by the nearest side
    const ex = s.hx - Math.abs(lx),
      ez = s.hz - Math.abs(lz);
    fx = ex < ez ? Math.sign(lx || 1) * (s.hx + rad) : lx;
    fz = ex < ez ? lz : Math.sign(lz || 1) * (s.hz + rad);
  }
  return [s.x + fx * c + fz * n, s.z - fx * n + fz * c];
}
export interface WalkInput {
  /** wanted direction on the ground, length 0 to 1 */ x: number;
  z: number;
}
export class Walker {
  x = 0;
  z = 0;
  y = 0;
  vx = 0;
  vz = 0;
  vy = 0;
  yaw = Math.PI;
  px = 0;
  pz = 0;
  py = 0;
  grounded = true;
  /** where a tap asked to go */ goal: { x: number; z: number; near: number } | null = null;
  landed = 0;
  private acc = 0;
  private buffer = 0;
  private air = 0;
  private stuck = 0;
  private side = 0;
  constructor(
    private solids: Solid[] = SOLIDS,
    private floors: Floor[] = [],
    private edge: { x0: number; x1: number; z0: number; z1: number } = EDGE,
  ) {}
  place(x: number, z: number, yaw: number, y = 0) {
    Object.assign(this, { x, z, y, px: x, pz: z, py: y, vx: 0, vz: 0, vy: 0, yaw, grounded: true, goal: null, acc: 0 });
  }
  setSolids(s: Solid[], floors = this.floors) {
    this.solids = s;
    this.floors = floors;
  }
  jump() {
    this.buffer = WALK.buffer;
  }
  get speed() {
    return Math.hypot(this.vx, this.vz);
  }
  /** Runs whole fixed steps and returns how far between two of them the picture is. */
  update(dt: number, input: WalkInput): number {
    this.acc = Math.min(this.acc + dt, 0.1);
    this.landed = 0;
    while (this.acc >= WALK.step) {
      this.acc -= WALK.step;
      this.step(input);
    }
    return this.acc / WALK.step;
  }
  step(input: WalkInput) {
    const h = WALK.step;
    this.px = this.x;
    this.pz = this.z;
    this.py = this.y;
    let wx = input.x,
      wz = input.z;
    const l = Math.hypot(wx, wz);
    if (l > 1) {
      wx /= l;
      wz /= l;
    }
    if (l > 0.05) this.goal = null;
    else if (this.goal) [wx, wz] = this.steer();
    const k = (this.grounded ? WALK.accel : WALK.air) * h,
      dx = wx * WALK.run - this.vx,
      dz = wz * WALK.run - this.vz,
      d = Math.hypot(dx, dz);
    if (d > k) {
      this.vx += (dx / d) * k;
      this.vz += (dz / d) * k;
    } else {
      this.vx += dx;
      this.vz += dz;
    }
    this.buffer -= h;
    this.air = this.grounded ? 0 : this.air + h;
    if (this.buffer > 0 && (this.grounded || (this.air < WALK.coyote && this.vy <= 0))) {
      this.vy = WALK.jump;
      this.grounded = false;
      this.buffer = 0;
      this.air = WALK.coyote;
    }
    if (!this.grounded) {
      this.vy -= WALK.gravity * h;
      this.y += this.vy * h;
      const g = this.vy <= 0 ? groundAt(this.floors, this.x, this.z, this.py) : -1;
      if (this.y <= g) {
        this.landed = -this.vy;
        this.y = g;
        this.vy = 0;
        this.grounded = true;
      }
    }
    this.x += this.vx * h;
    this.z += this.vz * h;
    this.collide();
    if (this.grounded) {
      // follow steps up and down, and fall off an edge
      const g = groundAt(this.floors, this.x, this.z, this.y);
      if (g < this.y - WALK.climb) {
        this.grounded = false;
        this.vy = 0;
      } else this.y = g;
    }
    const moved = Math.hypot(this.x - this.px, this.z - this.pz);
    if (this.goal) {
      // blocked on the way to a tapped place: go round it on one side, then give up
      this.stuck = moved < WALK.run * h * 0.35 ? this.stuck + h : Math.max(0, this.stuck - h * 0.5);
      if (this.stuck > 2.5) this.goal = null;
    } else this.stuck = 0;
    const v = Math.hypot(this.vx, this.vz);
    if (v > 0.25) {
      const want = Math.atan2(this.vx, this.vz),
        t = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
      this.yaw += t * (1 - Math.exp(-13 * h));
    }
  }
  /** Head for the goal, bending round whatever stands close in front. */
  private steer(): [number, number] {
    const g = this.goal!,
      dx = g.x - this.x,
      dz = g.z - this.z,
      d = Math.hypot(dx, dz);
    if (d <= g.near) {
      this.goal = null;
      this.side = 0;
      return [0, 0];
    }
    const ux = dx / d,
      uz = dz / d,
      clear = (a: number) => {
        const c = Math.cos(a),
          s = Math.sin(a),
          vx = ux * c - uz * s,
          vz = ux * s + uz * c;
        for (let t = 0.25; t <= Math.min(1.5, d); t += 0.25)
          if (this.hits(this.x + vx * t, this.z + vz * t, WALK.radius + 0.06)) return null;
        return [vx, vz] as [number, number];
      };
    const slow = Math.min(1, (d - g.near) / 0.5 + 0.3);
    const straight = clear(0);
    if (straight) {
      this.side = 0;
      return [straight[0] * slow, straight[1] * slow];
    }
    for (const first of this.side ? [this.side] : [1, -1])
      for (let a = 0.3; a < 2.6; a += 0.3)
        for (const s of this.side ? [first] : [first, -first]) {
          const v = clear(a * s);
          if (v) {
            this.side = s;
            return v;
          }
        }
    this.side = -this.side || 1;
    return [ux, uz];
  }
  /** what could matter in the next moments, so a large map costs no more than a small one */ private close: Solid[] = [];
  private near() {
    return this.solids.filter((s) => {
      if (s.lens || !level(s, this.y)) return false;
      const r = 'r' in s ? s.r : Math.hypot(s.hx, s.hz);
      return Math.abs(s.x - this.x) < r + 2.2 && Math.abs(s.z - this.z) < r + 2.2;
    });
  }
  private hits(x: number, z: number, r: number) {
    return (
      x < this.edge.x0 || x > this.edge.x1 || z < this.edge.z0 || z > this.edge.z1 || this.close.some((s) => pushOut(s, x, z, r))
    );
  }
  private collide() {
    this.close = this.near();
    for (let i = 0; i < 10; i++) {
      let any = false;
      for (const s of this.close) {
        const p = pushOut(s, this.x, this.z, WALK.radius);
        if (!p) continue;
        any = true;
        const nx = p[0] - this.x,
          nz = p[1] - this.z,
          n = Math.hypot(nx, nz) || 1,
          into = (this.vx * nx + this.vz * nz) / n;
        [this.x, this.z] = p;
        if (into < 0) {
          this.vx -= (into * nx) / n;
          this.vz -= (into * nz) / n;
        }
      }
      if (!any) break;
    }
    this.x = Math.max(this.edge.x0, Math.min(this.edge.x1, this.x));
    this.z = Math.max(this.edge.z0, Math.min(this.edge.z1, this.z));
    // wedged into a corner too tight to stand in: stay where the last step ended
    if (this.close.some((s) => pushOut(s, this.x, this.z, WALK.radius - 0.02))) {
      this.x = this.px;
      this.z = this.pz;
      this.vx = this.vz = 0;
    }
  }
}
/** How far the camera can sit behind a person before something tall gets in between. `rise` is how fast it climbs on the way. */
export function clearDistance(
  x: number,
  z: number,
  dirX: number,
  dirZ: number,
  want: number,
  solids: Solid[] = SOLIDS,
  from = 1.3,
  rise = 0,
) {
  const tall = solids.filter((s) => s.tall && Math.hypot(s.x - x, s.z - z) < want + 9);
  for (let t = 0.4; t < want; t += 0.2)
    for (const s of tall)
      if (level(s, from + rise * t - 0.15, 0.3) && pushOut(s, x + dirX * t, z + dirZ * t, 0.3)) return Math.max(1.3, t - 0.2);
  return want;
}
