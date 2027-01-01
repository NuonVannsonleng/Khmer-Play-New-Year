import { clamp, type Rng } from '../core/rng';
import type { Difficulty } from '../core/types';
import { type Aim, RULES, crossing, launch } from './rules';

export const SKILL = {
  easy: { react: [0.3, 0.46], err: 0.5, time: 0.085, speed: 0.72, aim: 0.5, press: 0.8 },
  normal: { react: [0.2, 0.33], err: 0.26, time: 0.05, speed: 0.9, aim: 0.3, press: 0.93 },
  hard: { react: [0.13, 0.22], err: 0.13, time: 0.03, speed: 1, aim: 0.16, press: 0.985 },
} satisfies Record<Difficulty, unknown>;

/** Pick an exposed lane, then solve power for it with the same launch function a person uses. */
export function planThrow(r: Rng, d: Difficulty, side: 1 | -1, fromZ: number, catcherZ: number, wind: number): Aim {
  const lanes = RULES.lanes.filter((z) => z !== 0),
    far = Math.abs(lanes[0] - catcherZ) > Math.abs(lanes[1] - catcherZ) ? lanes[0] : lanes[1];
  const z = r() < (d === 'easy' ? 0.5 : 0.72) ? far : r.pick(RULES.lanes);
  const elev = r.range(d === 'hard' ? 9 : 14, d === 'hard' ? 22 : 32);
  let best: Aim = { z, elev, power: 0.6 },
    bs = 1e9;
  for (let p = 0; p <= 1.001; p += 0.05)
    for (let k = -2; k <= 2; k++) {
      const a = { z: clamp(z + k * 0.3, -RULES.maxAimZ, RULES.maxAimZ), elev, power: p };
      const c = crossing(launch(side, fromZ, a), wind, side * RULES.lineX);
      if (!c) continue;
      const s = Math.abs(c.b.z - z) * 2 + Math.abs(c.b.y - 1.0);
      if (s < bs) {
        bs = s;
        best = a;
      }
    }
  const e = SKILL[d].aim;
  return {
    z: clamp(best.z + r.range(-e, e), -RULES.maxAimZ, RULES.maxAimZ),
    elev: best.elev + r.range(-e, e) * 6,
    power: clamp(best.power + r.range(-e, e) * 0.16, 0, 1),
  };
}
export interface CatchPlan {
  at: number;
  z: number;
  press: number;
  speed: number;
}
/** Read the arc after a reaction delay, run to it, and press near arrival. Errors stay inside the same reach a person has. */
export function planCatch(r: Rng, d: Difficulty, b: ReturnType<typeof launch>, wind: number, x: number): CatchPlan {
  const k = SKILL[d],
    c = crossing(b, wind, x);
  return {
    at: r.range(k.react[0], k.react[1]),
    z: clamp((c?.b.z ?? b.z) + r.range(-k.err, k.err), -RULES.halfWidth, RULES.halfWidth),
    press: c && r() < k.press ? Math.max(0.05, c.t - 0.16 + r.range(-k.time, k.time) * 1.6) : 99,
    speed: k.speed,
  };
}
