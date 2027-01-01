import { type Rng, rng } from '../core/rng';
import type { Difficulty } from '../core/types';
export const RULES = {
  time: 30,
  chicks: 4,
  space: 0.72,
  arena: 4.6,
  hen: 3.3,
  accel: 13,
  block: 0.55,
  cooldown: 1.35,
  blockReach: 1.15,
  bodyR: 0.5,
  tagReach: 0.52,
  telegraph: 0.62,
  recover: 0.95,
  circleR: 2.6,
} as const;
export interface Attack {
  wait: number;
  dir: 1 | -1;
  feint: boolean;
  dash: number;
  speed: number;
}
const K: Record<Difficulty, { wait: [number, number]; speed: number; feint: number }> = {
  easy: { wait: [1.5, 2.3], speed: 4.3, feint: 0.15 },
  normal: { wait: [1.0, 1.8], speed: 5.0, feint: 0.3 },
  hard: { wait: [0.65, 1.25], speed: 5.6, feint: 0.42 },
};
/** The attacker's whole plan is written first, so both people on a shared phone meet the same rushes. */
export function attackPlan(seed: number, d: Difficulty): Attack[] {
  const r: Rng = rng(seed, 'attack'),
    k = K[d];
  return Array.from({ length: 30 }, (_, i) => ({
    wait: (i === 0 ? 1.1 : 0) + r.range(...k.wait) * (1 - Math.min(0.3, i * 0.025)),
    dir: r.sign(),
    feint: i > 0 && r() < k.feint,
    dash: r.range(0.72, 0.95),
    speed: k.speed * (1 + Math.min(0.16, i * 0.014)),
  }));
}
