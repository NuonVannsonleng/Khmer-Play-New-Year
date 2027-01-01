import { cos, hypot, sin } from '../core/dmath';
import { type Rng, TAU, clamp, rng } from '../core/rng';
import type { Difficulty } from '../core/types';
export const RULES = {
  crossings: 18,
  perTier: 6,
  hearts: 3,
  ring: 1.62,
  sitters: 8,
  v0: 3.5,
  g: 10.5,
  buffer: 0.12,
  grace: 0.08,
  clear: 100,
  clean: 25,
  cleanWin: 0.065,
  lead: 2.4,
  rest: 0.24,
} as const;
const TIERS: Record<Difficulty, { gap: number[]; h: number[]; tell: number[] }> = {
  easy: { gap: [3.0, 2.6, 2.25], h: [0.32, 0.36, 0.4], tell: [0.85, 0.78, 0.7] },
  normal: { gap: [2.7, 2.25, 1.9], h: [0.36, 0.42, 0.46], tell: [0.78, 0.7, 0.62] },
  hard: { gap: [2.4, 1.95, 1.6], h: [0.4, 0.45, 0.49], tell: [0.7, 0.62, 0.56] },
};
export interface Crossing {
  t: number;
  gap: number;
  inward: boolean;
  tier: number;
  h: number;
  tell: number;
}
/** In through one pair, out through the pair opposite, round the outside and in again one place along. */
export function course(seed: number, d: Difficulty, slow = 1): Crossing[] {
  const r: Rng = rng(seed, 'course'),
    T = TIERS[d],
    out: Crossing[] = [];
  let t = RULES.lead,
    g = r.int(8);
  const turn = r.sign();
  for (let i = 0; i < RULES.crossings; i++) {
    const tier = Math.floor(i / RULES.perTier),
      inward = i % 2 === 0;
    if (i > 0) {
      g = (g + (inward ? turn : 4) + 8) % 8;
      t += T.gap[tier] * slow * (inward ? 1.06 : 0.94);
    }
    out.push({ t, gap: g, inward, tier, h: T.h[tier], tell: T.tell[tier] });
  }
  return out;
}
export const gapAngle = (g: number) => ((g + 0.5) / 8) * TAU;
export const flight = (RULES.v0 * 2) / RULES.g;
export const heightAt = (s: number) => (s < 0 || s > flight ? 0 : Math.max(0, RULES.v0 * s - 0.5 * RULES.g * s * s));
/** How long before the crossing a jump may start, [latest, earliest], for feet to pass over height h. */
export function takeoffWindow(h: number): [number, number] {
  const D = Math.sqrt(Math.max(0, RULES.v0 * RULES.v0 - 2 * RULES.g * h));
  return [(RULES.v0 - D) / RULES.g, (RULES.v0 + D) / RULES.g];
}
export const ideal = flight / 2;
/** Height of the linked hands over time. Shoulders dip at the tell, arms are up before the runner arrives. */
export function armHeight(c: Crossing, t: number) {
  const k = t - (c.t - c.tell);
  if (k < 0) return RULES.rest;
  if (t > c.t + 0.28) return RULES.rest + (c.h - RULES.rest) * clamp(1 - (t - c.t - 0.28) / 0.3, 0, 1);
  if (k < 0.16) return RULES.rest - sin((k / 0.16) * Math.PI) * 0.06;
  const u = clamp((k - 0.16) / Math.max(0.12, c.tell - 0.16 - 0.16), 0, 1);
  return RULES.rest + (c.h - RULES.rest) * u * u * (3 - 2 * u);
}
export interface Spot {
  x: number;
  z: number;
  dx: number;
  dz: number;
}
/** Runner position on the ground plane, a smooth curve through every crossing. */
export function pathAt(cs: Crossing[], t: number, o: Spot): Spot {
  const P = (c: Crossing) => {
    const a = gapAngle(c.gap),
      s = c.inward ? -1 : 1;
    return { x: sin(a) * RULES.ring, z: cos(a) * RULES.ring, tx: sin(a) * s, tz: cos(a) * s };
  };
  if (t <= cs[0].t) {
    const p = P(cs[0]),
      v = 2.0,
      k = (t - cs[0].t) * v;
    o.x = p.x + p.tx * k;
    o.z = p.z + p.tz * k;
    o.dx = p.tx;
    o.dz = p.tz;
    return o;
  }
  const last = cs[cs.length - 1];
  if (t >= last.t) {
    const p = P(last),
      k = Math.min(1.9, (t - last.t) * 2.0);
    o.x = p.x + p.tx * k;
    o.z = p.z + p.tz * k;
    o.dx = p.tx;
    o.dz = p.tz;
    return o;
  }
  let i = 0;
  while (cs[i + 1].t <= t) i++;
  const a = P(cs[i]),
    b = P(cs[i + 1]),
    u = (t - cs[i].t) / (cs[i + 1].t - cs[i].t),
    m = cs[i].inward ? RULES.ring * 2 : 4.9,
    u2 = u * u,
    u3 = u2 * u;
  const h = [2 * u3 - 3 * u2 + 1, u3 - 2 * u2 + u, -2 * u3 + 3 * u2, u3 - u2],
    g = [6 * u2 - 6 * u, 3 * u2 - 4 * u + 1, -6 * u2 + 6 * u, 3 * u2 - 2 * u];
  o.x = h[0] * a.x + h[1] * a.tx * m + h[2] * b.x + h[3] * b.tx * m;
  o.z = h[0] * a.z + h[1] * a.tz * m + h[2] * b.z + h[3] * b.tz * m;
  const dx = g[0] * a.x + g[1] * a.tx * m + g[2] * b.x + g[3] * b.tx * m,
    dz = g[0] * a.z + g[1] * a.tz * m + g[2] * b.z + g[3] * b.tz * m,
    l = hypot(dx, dz) || 1;
  o.dx = dx / l;
  o.dz = dz / l;
  return o;
}
