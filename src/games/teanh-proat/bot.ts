import { type Rng, rng } from '../core/rng';
import type { Difficulty } from '../core/types';
import { RULES, pulseTime } from './rules';
export interface Pull {
  t: number;
  q: number;
  surge: boolean;
}
const K: Record<Difficulty, { q: number; miss: number; surge: number }> = {
  easy: { q: 0.5, miss: 0.22, surge: 1 },
  normal: { q: 0.68, miss: 0.12, surge: 2 },
  hard: { q: 0.86, miss: 0.05, surge: 3 },
};
/** The whole pattern is written down before the round, so two people sharing a phone face identical pulls. */
export function recordPattern(seed: number, d: Difficulty): Pull[] {
  const r: Rng = rng(seed, 'bot'),
    k = K[d],
    out: Pull[] = [];
  const starts = Array.from({ length: k.surge }, (_, i) => 4 + ((i + r.range(0.2, 0.8)) * 14) / k.surge);
  let tired = 0;
  for (let n = 1; ; n++) {
    const t = pulseTime(n);
    if (t > RULES.time) break;
    const surge = starts.some((s) => t >= s && t < s + RULES.surgeTime);
    tired = Math.max(0, tired - 0.02 + (surge ? 0.05 : 0));
    if (r() < k.miss + tired && !surge) continue;
    out.push({ t: t + r.range(-0.04, 0.05), q: Math.max(0.2, k.q + r.range(-0.18, 0.18) - tired), surge });
  }
  return out;
}
