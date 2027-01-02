import type { LeakRingSim } from '@/games/leak-kanseng/classic';
import type { PongSim } from '@/games/pongrat/classic';
import { describe, expect, it } from 'vitest';
import { createSim, isLive } from '@/games/registry';
import type { GameModeId, VariantId } from '@/games/core/types';
import { crossAt } from '@/games/lort-antaek/classic';
import { heightAt, RULES as LORT } from '@/games/lort-antaek/rules';
import { cfg } from './helpers';
import { driver, match } from './play-classic';

const ALL: [GameModeId, VariantId][] = [
  ['chol-chhoung', 'classic'],
  ['bos-angkunh', 'classic'],
  ['teanh-proat', 'classic'],
  ['leak-kanseng', 'classic'],
  ['chab-kon-khlaeng', 'classic'],
  ['sdaech-chong', 'classic'],
  ['kouh-traloak', 'classic'],
  ['kouh-traloak', 'race'],
  ['lort-antaek', 'classic'],
  ['kham-pekuok', 'classic'],
  ['ram-kaoey', 'classic'],
  ['boum-teuk', 'classic'],
  ['pongrat', 'classic'],
  ['lout-bav', 'classic'],
  ['dandeum-sloek', 'classic'],
  ['veay-kaom', 'classic'],
];
describe.each(ALL)('%s (%s) with a person', (mode, variant) => {
  it('can be finished alone and shared, and the person can score', async () => {
    const solo = await match(mode, variant, 50, 'normal'),
      both = await match(mode, variant, 50, 'normal', true);
    for (const { s } of [solo, both]) {
      expect(s.done).toBe(true);
      expect(s.outcome()!.scores.every(Number.isFinite)).toBe(true);
      s.dispose();
    }
    if (mode !== 'sdaech-chong') expect(both.s.outcome()!.scores.some((v) => v > 0)).toBe(true);
  }, 20000);
  it('sharing: control only changes hands through the "pass it on" screen', async () => {
    const s = await createSim(cfg(mode, ['human', 'human'], { seed: 50, difficulty: 'normal', variant })),
      drive = driver(50);
    let holder = s.hud.turn;
    for (let i = 0; i < 60 * 500 && !s.done; i++) {
      if (s.handoff) {
        holder = s.handoff.to;
        s.input(holder, { t: 'ready' });
      }
      drive(s);
      s.fixedStep();
      if (!s.done && s.hud.enabled) expect(s.hud.turn, `tick ${s.tick}`).toBe(holder);
    }
    s.dispose();
  }, 20000);
  it('can be lost: doing nothing never beats a friend who plays', async () => {
    if (mode === 'sdaech-chong') return;
    const s = await createSim(cfg(mode, ['human', 'bot'], { seed: 7, difficulty: 'normal', variant }));
    for (let i = 0; i < 60 * 600 && !s.done; i++) s.fixedStep();
    expect(s.done).toBe(true);
    const o = s.outcome()!;
    expect(o.winners.includes(0) && !o.tie).toBe(false);
    s.dispose();
  }, 20000);
});
it.each(ALL.filter(([m, v]) => isLive(m, v)))(
  '%s (%s) ends by itself when two friends online both stop playing',
  async (mode, variant) => {
    const s = await createSim({ ...cfg(mode, ['human', 'human'], { seed: 7, variant }), online: true, live: true });
    for (let i = 0; i < 60 * 240 && !s.done; i++) s.fixedStep();
    expect(s.done).toBe(true);
    s.dispose();
  },
);
describe('classic rules', () => {
  it('Leak Kanseng: the scarf can be left behind anybody, and nobody is told', async () => {
    const seats = new Set<number>();
    for (const seed of [3, 50, 87, 12, 9, 31]) {
      const s = (await createSim(
        cfg('leak-kanseng', [seed % 2 ? 'human' : 'bot', 'bot'], { seed, variant: 'classic' }),
      )) as LeakRingSim;
      for (let i = 0; i < 60 * 300 && !s.done; i++) {
        for (const e of s.fixedStep())
          if (e.type === 'hiddenDrop') {
            seats.add(e.i!);
            // whoever sits still keeps the same words on the screen
            if (s.snapshot().walker !== 0) expect(s.hud.caption?.k).toBe('leak.c.sit');
          }
        const x = s.snapshot();
        // somebody is always sitting in every seat but the one that was left
        expect(x.seat.filter((v) => v < 0).length).toBe(x.phase === 'chase' ? 1 : 0);
      }
      s.dispose();
    }
    expect(seats.size).toBeGreaterThan(7);
  }, 20000);
  it('Pongrat: couples are cut all round the ring, and partners really change', async () => {
    const places = new Set<number>();
    for (const seed of [1, 2, 3, 4]) {
      const s = (await createSim(cfg('pongrat', ['human', 'bot'], { seed, variant: 'classic' }))) as PongSim,
        before = s.snapshot().couples.map((c) => [...c.who]);
      for (let i = 0; i < 60 * 300 && !s.done; i++) {
        s.fixedStep();
        const x = s.snapshot();
        for (const c of x.chases) if (c.phase === 'run') places.add(c.gap);
        expect(new Set(x.couples.flatMap((c) => c.who)).size).toBe(s.bodies);
      }
      expect(s.snapshot().couples.map((c) => [...c.who])).not.toEqual(before);
      s.dispose();
    }
    expect(places.size).toBe(6);
  }, 20000);
  it('Lort Antaek: resting arms can be cleared and lifted arms cannot', () => {
    expect(heightAt(crossAt)).toBeGreaterThan(LORT.rest + 0.1);
    expect(heightAt(crossAt)).toBeLessThan(0.64);
  });
  it('Teanh Proat: pulling before the drum moves nothing', async () => {
    const s = await createSim(cfg('teanh-proat', ['human', 'bot'], { seed: 4, variant: 'classic' }));
    for (let i = 0; i < 90; i++) {
      s.input(0, { t: 'down', k: i % 2 ? 'left' : 'right' });
      s.fixedStep();
      const q = s.snapshot() as { phase: string; marker: number };
      if (q.phase === 'brace') expect(Math.abs(q.marker)).toBeLessThan(1e-6);
    }
    s.dispose();
  });
  it('Sdaech Chong: both versions deal the same guess, and classic pays only for a match', async () => {
    const { s, ev } = await match('sdaech-chong', 'classic', 12, 'normal', true);
    const hits = ev.filter((e) => e.type === 'match').length;
    expect(s.outcome()!.scores.reduce((a, b) => a + b, 0)).toBe(hits);
    s.dispose();
  });
});
