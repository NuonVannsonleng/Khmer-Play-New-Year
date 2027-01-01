import { type Cmd, type GameEvent, STEP, type Sim } from './types';

/** The bridge between display frames and the 60 Hz rules. No rendering here, so tests run the same code the game runs. */
export interface Clocked {
  sim: Sim;
  acc: number;
  clock: number;
  queue: { due: number; cmd: Cmd }[];
}

/** `since` is how many seconds after the last frame the press happened. */
export const enqueue = (l: Clocked, cmd: Cmd, since: number) => {
  l.queue.push({ due: l.clock + l.acc + since, cmd });
};

/** Run every fixed step this frame owes. Presses land on the step they belong to, so 30 and 60 fps agree. */
export function advance(l: Clocked, dt: number, o: { speed?: number; latency?: number; onTick?: () => void } = {}): GameEvent[] {
  const out: GameEvent[] = [];
  const speed = o.speed ?? 1;
  const cap = 8 * speed;
  l.acc += Math.min(dt, 0.12) * speed;
  let n = 0;
  while (l.acc >= STEP - 1e-9 && n < cap) {
    l.acc -= STEP;
    l.clock += STEP;
    n++;
    if (l.queue.length) {
      const due = l.queue.filter((q) => q.due <= l.clock);
      l.queue = l.queue.filter((q) => q.due > l.clock);
      for (const { due: at, cmd } of due)
        l.sim.input(l.sim.hud.turn, cmd.t === 'down' || cmd.t === 'up' ? { ...cmd, ago: l.clock - at + (o.latency ?? 0) } : cmd);
    }
    out.push(...l.sim.fixedStep());
    o.onTick?.();
    if (l.sim.done || l.sim.handoff) {
      l.acc = 0;
      break;
    }
  }
  if (n >= cap) l.acc = 0;
  return out;
}
