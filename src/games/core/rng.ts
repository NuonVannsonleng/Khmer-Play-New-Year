import { atan2, cos, sin } from './dmath';
/** Small seeded generator. Each concern (bot, environment, gameplay) takes its own stream so one never shifts another. */
export type Rng = (() => number) & {
  /** where the stream is, so a match can be saved and replayed */ readonly state: number;

  range(a: number, b: number): number;
  int(n: number): number;
  pick<T>(a: readonly T[]): T;
  sign(): 1 | -1;
};
export function rng(seed: number, stream = ''): Rng {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < stream.length; i++) h = Math.imul(h ^ stream.charCodeAt(i), 0x01000193) >>> 0;
  const f = () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = 0; i < 4; i++) f();
  return dress(f, () => h);
}
/** Carry on from a saved place in the stream. */
export function rngAt(h: number): Rng {
  const f = () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return dress(f, () => h);
}
function dress(f: () => number, at: () => number): Rng {
  Object.defineProperty(f, 'state', { get: at });
  return Object.assign(f, {
    range: (a: number, b: number) => a + (b - a) * f(),
    int: (n: number) => Math.floor(f() * n),
    pick: <T>(a: readonly T[]) => a[Math.floor(f() * a.length)],
    sign: () => (f() < 0.5 ? -1 : 1) as 1 | -1,
  }) as Rng;
}
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const approach = (x: number, to: number, step: number) => (x < to ? Math.min(to, x + step) : Math.max(to, x - step));
export const wrapAngle = (a: number) => atan2(sin(a), cos(a));
export const TAU = Math.PI * 2;
