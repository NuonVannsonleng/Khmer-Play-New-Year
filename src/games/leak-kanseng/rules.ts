import { type Rng, TAU, rng, wrapAngle } from '../core/rng';
import type { Difficulty } from '../core/types';

export const RULES = {
  sitters: 8,
  runs: 3,
  ring: 2.05,
  path: 2.85,
  sneak: 1.15,
  jog: 2.35,
  laps: 2,
  dropArc: 0.34,
  near: 0.62,
  reclaim: 150,
  seat: 100,
  leadMax: 50,
  tagGap: 0.3,
  leadFull: 11,
  warn: 0.85,
  listen: 1.7,
  runMin: 2.9,
  runMax: 4.7,
  chaser: { easy: 4.9, normal: 5.4, hard: 5.9 } as Record<Difficulty, number>,
  getUp: 0.55,
} as const;
/** Each sitter repeats chat → warning → listening on their own clock. Written before the run, so everyone faces the same circle. */
export interface Alert {
  period: number;
  offset: number;
  keen: number;
  patience: number;
}
export const schedule = (seed: number, run: number, d: Difficulty): Alert[] => {
  const r: Rng = rng(seed + run * 101, 'circle'),
    k = d === 'easy' ? 0.7 : d === 'hard' ? 1.3 : 1;
  return Array.from({ length: RULES.sitters }, () => ({
    period: r.range(5, 8.4) / (0.7 + 0.3 * k),
    offset: r.range(0, 8),
    keen: r.range(0.55, 1.15) * k,
    patience: r.range(3.6, 10.5) / k,
  }));
};
export type Mood = 'calm' | 'warn' | 'listen';
export function moodAt(a: Alert, t: number): Mood {
  const p = (t + a.offset) % a.period,
    on = a.period - RULES.listen;
  return p > on ? 'listen' : p > on - RULES.warn ? 'warn' : 'calm';
}
export const seatAngle = (i: number) => (i / RULES.sitters) * TAU;
/** Nearest sitter to an angle and the signed distance to them in radians. */
export const nearest = (a: number) => {
  let b = 0,
    d = 9;
  for (let i = 0; i < RULES.sitters; i++) {
    const k = wrapAngle(a - seatAngle(i));
    if (Math.abs(k) < Math.abs(d)) {
      d = k;
      b = i;
    }
  }
  return { i: b, d };
};
/** Notice pressure per second from the walker being close to an attentive friend. */
export const pressure = (m: Mood, sneaking: boolean, keen: number, dist: number) =>
  dist > RULES.near
    ? 0
    : (1 - dist / RULES.near) *
      keen *
      (m === 'listen' ? (sneaking ? 0.5 : 2.3) : m === 'warn' ? (sneaking ? 0.12 : 0.85) : sneaking ? 0 : 0.2);
