import { createSim } from '@/games/registry';
import type { Btn, GameModeId, Sim, VariantId } from '@/games/core/types';
import { person } from '../person';
import { cfg } from './helpers';

/** Feed the scripted person into a simulation, as key presses. */
export function driver(seed = 11) {
  const held: Record<string, boolean> = {},
    mem: Record<string, unknown> = { r: seed * 7919 + 1 };
  return (x: Sim) => {
    const p = x.hud.turn,
      c = x.cfg;
    if (x.hud.enabled && x.hud.choices) {
      if (x.tick % 30 === 0) x.input(p, { t: 'choose', i: x.hud.choices[(x.tick / 30) % x.hud.choices.length] });
      return;
    }
    const o = person(mem, x.snapshot(), x.hud, c.mode, c.variant, x.tick / 60);
    for (const [k, on] of Object.entries(o.hold))
      if (!!held[k] !== on) {
        held[k] = on;
        x.input(p, { t: on ? 'down' : 'up', k: k as Btn });
      }
    for (const k of o.tap) {
      x.input(p, { t: 'down', k: k as Btn });
      x.input(p, { t: 'up', k: k as Btn });
    }
  };
}
export async function match(
  mode: GameModeId,
  variant: VariantId,
  seed: number,
  difficulty: 'easy' | 'normal' | 'hard',
  local = false,
) {
  const s = await createSim(cfg(mode, ['human', local ? 'human' : 'bot'], { seed, difficulty, variant })),
    drive = driver(seed);
  const ev = [];
  for (let i = 0; i < 60 * 500 && !s.done; i++) {
    if (s.handoff) s.input(s.handoff.to, { t: 'ready' });
    drive(s);
    ev.push(...s.fixedStep());
  }
  return { s, ev };
}
