import { describe, expect, it } from 'vitest';
import * as D from '@/games/core/dmath';
import { rng } from '@/games/core/rng';
import { copy } from '@/games/core/state';
import { MODE_IDS, type GameModeId, type VariantId } from '@/games/core/types';
import { isCrowd, isLive, MODES } from '@/games/registry';
import { type Wire, wire } from './wire';

const agree = async (mode: GameModeId, variant: VariantId, w: Wire) => {
  const r = await wire(mode, variant, w),
    o = r.phones.map((p) => p.sim.outcome());
  for (const p of r.phones) {
    expect(p.net.final, `phone ${p.net.me} finished`).toBe(true);
    expect(p.net.desync, `phone ${p.net.me} in step`).toBe(false);
  }
  for (const x of o.slice(1)) {
    expect(x!.scores).toEqual(o[0]!.scores);
    expect(x!.winners).toEqual(o[0]!.winners);
    expect(x!.stats).toEqual(o[0]!.stats);
  }
  // a result is announced once, however often the match was corrected
  for (const p of r.phones) expect(p.ev.filter((e) => e.type === 'matchEnd')).toHaveLength(1);
  return r;
};
const all = MODE_IDS.flatMap((m) => MODES[m].variants.map((v) => [m, v] as const));
const NETS: Record<string, Wire> = {
  'good wifi': { delay: 0.02, jitter: 0.015 },
  'slow mobile data, one phone at 30 fps': { delay: 0.14, jitter: 0.12, fps: [60, 30], seed: 9 },
  'lost for three seconds': { delay: 0.05, jitter: 0.03, outage: [6, 9], seed: 21 },
};
describe.each(Object.entries(NETS))('two phones, %s', (_, w) => {
  it.each(all)('%s %s ends the same on both', async (m, v) => void (await agree(m, v, w)), 20000);
});
describe('two phones', () => {
  it('King’s Challenges works for six', async () => {
    const r = await agree('sdaech-chong', 'challenges', { delay: 0.06, jitter: 0.05, people: 6 });
    expect(r.phones).toHaveLength(6);
  });
  it('a watcher is never shown a secret choice or given buttons', async () => {
    const { phones } = await wire('sdaech-chong', 'classic', { delay: 0.03, jitter: 0.01 });
    const s = phones[0].sim;
    s.reset();
    s.hud.turn = 1;
    Object.assign(s.hud, { enabled: true, scheme: 'choose', choices: [0, 1, 2] });
    expect(s.look()).toMatchObject({ watching: 1, enabled: false, scheme: 'none', choices: null });
  });
  it('games with two roles give each person their own buttons', async () => {
    const { phones } = await wire('chab-kon-khlaeng', 'classic', { delay: 0.03, jitter: 0.01 });
    phones.forEach((p) => p.sim.reset());
    expect(phones.map((p) => p.sim.look().scheme)).toEqual(['stick', 'hunt']);
    expect(isLive('chab-kon-khlaeng', 'classic')).toBe(true);
  });
});
const crowds = all.filter(([m, v]) => isCrowd(m, v));
describe('a whole crowd', () => {
  it.each(crowds)(
    '%s %s ends the same on five phones',
    async (m, v) => void (await agree(m, v, { delay: 0.06, jitter: 0.05, people: 5 })),
    60000,
  );
  it.each(crowds)(
    '%s %s goes on when one of four leaves',
    async (m, v) => {
      const r = await agree(m, v, { delay: 0.05, jitter: 0.04, people: 4, leaver: [1, 9], seed: 3 });
      expect(r.phones).toHaveLength(3);
      for (const p of r.phones) if (r.seconds > 12) expect(p.sim.isBot(1)).toBe(true);
    },
    60000,
  );
});
describe('identical on every browser', () => {
  it('the maths is as good as the built-in one', () => {
    const r = rng(3);
    for (let i = 0; i < 20000; i++) {
      const x = r.range(-60, 60),
        y = r.range(-60, 60);
      expect(Math.abs(D.sin(x) - Math.sin(x))).toBeLessThan(1e-13);
      expect(Math.abs(D.cos(x) - Math.cos(x))).toBeLessThan(1e-13);
      expect(Math.abs(D.atan2(y, x) - Math.atan2(y, x))).toBeLessThan(1e-13);
      const e = Math.exp(x / 10);
      expect(Math.abs(D.exp(x / 10) - e) / e).toBeLessThan(1e-13);
    }
  });
  it('no game rule uses a function browsers may round differently', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    for (const d of readdirSync('src/games'))
      for (const f of ['sim.ts', 'classic.ts', 'rules.ts', 'bot.ts', 'race.ts', 'physics.ts', 'duo.ts', 'base.ts', 'rng.ts']) {
        let s = '';
        try {
          s = readFileSync(`src/games/${d}/${f}`, 'utf8');
        } catch {
          continue;
        }
        const code = s.replace(/\/\*[\s\S]*?\*\//g, '');
        expect(
          code.match(/Math\.(sin|cos|tan|a?tan2?|asin|acos|exp|log\w*|pow|hypot|cbrt|random)\b|\*\*/g),
          `${d}/${f}`,
        ).toBeNull();
      }
  });
  it('a saved match is a true copy, random streams included', () => {
    const r = rng(8);
    r();
    const shared = { a: 1 },
      a = { r, s: new Set([1]), m: new Map([[1, shared]]), shared },
      b = copy(a);
    expect([b.r(), b.r()]).toEqual([a.r(), a.r()]);
    expect(b.m.get(1)).toBe(b.shared);
    expect(b.shared).not.toBe(shared);
  });
});
