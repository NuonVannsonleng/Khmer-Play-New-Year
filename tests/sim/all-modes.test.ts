import { describe, expect, it } from 'vitest';
import { createSim } from '@/games/registry';
import { MODE_IDS, type VariantId, type GameModeId } from '@/games/core/types';
import { cfg, count, run } from './helpers';

const cases: [GameModeId, VariantId][] = [
  ...MODE_IDS.map((m) => [m, 'main'] as [GameModeId, VariantId]),
  ['sdaech-chong', 'challenges'],
  ['kouh-traloak', 'claps'],
  ['kouh-traloak', 'race'],
  ...MODE_IDS.map((m) => [m, 'classic'] as [GameModeId, VariantId]),
];
describe.each(cases)('%s (%s)', (mode, variant) => {
  it('plays a whole bot match, always ends, and pays each round once', async () => {
    for (const seed of [1, 77, 4242])
      for (const difficulty of ['easy', 'normal', 'hard'] as const) {
        const s = await createSim(cfg(mode, ['bot', 'bot'], { seed, difficulty, variant }));
        const ev = run(s);
        expect(s.done, `${mode} ${seed} ${difficulty}`).toBe(true);
        const o = s.outcome()!;
        expect(o.scores).toHaveLength(2);
        expect(o.winners.length).toBeGreaterThan(0);
        expect(o.tie).toBe(o.winners.length > 1);
        expect(count(ev, 'matchEnd')).toBe(1);
        expect(new Set(ev.map((e) => e.id)).size).toBe(ev.length);
        expect(s.fixedStep()).toHaveLength(0);
        s.dispose();
      }
  }, 30000);
  it('gives the same result for the same seed, and reset starts clean', async () => {
    const a = await createSim(cfg(mode, ['bot', 'bot'], { seed: 9, variant })),
      b = await createSim(cfg(mode, ['bot', 'bot'], { seed: 9, variant }));
    const ea = run(a),
      eb = run(b);
    expect(ea).toEqual(eb);
    expect(a.outcome()).toEqual(b.outcome());
    a.reset();
    expect(a.done).toBe(false);
    expect(a.outcome()).toBeNull();
    expect(a.tick).toBe(0);
    expect(a.hud.scores.every((v) => v === 0)).toBe(true);
    run(a);
    expect(a.outcome()!.scores).toEqual(b.outcome()!.scores);
    a.dispose();
    b.dispose();
  }, 30000);
  it('hands a local match between two people', async () => {
    const s = await createSim(cfg(mode, ['human', 'human'], { seed: 5, variant }));
    const ev = run(s, (x) => {
      const h = x.hud;
      if (!h.enabled) return;
      const p = h.turn;
      if (h.choices || h.scheme === 'vote' || h.scheme === 'perform') {
        if (x.tick % 40 === 0) x.input(p, { t: 'choose', i: 0 });
        return;
      }
      if (x.tick % 24 === 0) {
        x.input(p, { t: 'down', k: 'act' });
      }
      if (x.tick % 24 === 18) {
        x.input(p, { t: 'up', k: 'act' });
        x.input(p, { t: 'down', k: x.tick % 48 > 24 ? 'left' : 'right' });
        x.input(p, { t: 'up', k: 'left' });
        x.input(p, { t: 'up', k: 'right' });
      }
    });
    expect(s.done).toBe(true);
    expect(count(ev, 'matchEnd')).toBe(1);
    expect(s.outcome()!.scores).toHaveLength(2);
    s.dispose();
  }, 30000);
});
