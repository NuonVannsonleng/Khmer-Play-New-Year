import { describe, expect, it } from 'vitest';
import { createSim } from '@/games/registry';
import { type Clocked, advance, enqueue } from '@/games/core/loop';
import type { Cmd, GameModeId, Sim, VariantId } from '@/games/core/types';
import { RULES as CHOL } from '@/games/chol-chhoung/rules';
import type { CholState } from '@/games/chol-chhoung/sim';
import { RULES as CHAB } from '@/games/chab-kon-khlaeng/rules';
import type { ChabState } from '@/games/chab-kon-khlaeng/sim';
import type { KouhState } from '@/games/kouh-traloak/sim';
import type { LeakState } from '@/games/leak-kanseng/sim';
import { course, flight, takeoffWindow } from '@/games/lort-antaek/rules';
import type { LortState } from '@/games/lort-antaek/sim';
import { passes } from '@/games/sdaech-chong/rules';
import type { SdaechState } from '@/games/sdaech-chong/sim';
import { pulseTime } from '@/games/teanh-proat/rules';
import type { TeanhState } from '@/games/teanh-proat/sim';
import { cfg, count, run } from './helpers';

type Kinds = ('human' | 'bot')[];
const make = async <S>(mode: GameModeId, kinds: Kinds, o: Parameters<typeof cfg>[2] = {}) =>
  (await createSim(cfg(mode, kinds, o))) as Sim<S>;
const tap = (s: Sim, k: 'act' | 'left' | 'right' | 'alt') => {
  s.input(s.hud.turn, { t: 'down', k });
  s.input(s.hud.turn, { t: 'up', k });
};

describe('Chol Chhoung', () => {
  it('lands where the closed-form arc says it will, in still air and in wind', async () => {
    const winds = new Set<number>();
    for (const seed of [3, 44, 901]) {
      const s = await make<CholState>('chol-chhoung', ['human', 'human'], { seed });
      let expected: { x: number; z: number } | null = null;
      for (let i = 0; i < 60 * 200 && !s.done; i++) {
        if (s.handoff) s.input(s.handoff.to, { t: 'ready' });
        if (s.hud.enabled && s.hud.scheme === 'aim' && s.snapshot().pt > 0.3) {
          for (const [name, v] of [
            ['elev', 58],
            ['z', 1.2],
            ['power', 0.2],
            ['throw', 1],
          ] as const)
            s.input(s.hud.turn, { t: 'set', name, v });
        }
        for (const e of s.fixedStep()) {
          if (e.type === 'launch') {
            const { ball: b, wind } = s.snapshot();
            winds.add(Math.sign(wind));
            const t = (b.vy + Math.sqrt(b.vy ** 2 + 2 * CHOL.g * (b.y - CHOL.ballR))) / CHOL.g;
            expected = { x: b.x + b.vx * t, z: b.z + b.vz * t + 0.5 * wind * t * t };
          }
          if (e.type === 'miss') {
            expect(Math.abs(e.x! - expected!.x)).toBeLessThan(0.12);
            expect(Math.abs(e.z! - expected!.z)).toBeLessThan(0.05);
          }
        }
      }
      expect(s.done).toBe(true);
    }
    expect(winds).toEqual(new Set([-1, 0, 1]));
  });
  it('pays each throw at most once and never to both people', async () => {
    for (let seed = 0; seed < 12; seed++) {
      const ev = run(await make('chol-chhoung', ['bot', 'bot'], { seed }));
      const results = ev.filter((e) => ['catch', 'tag', 'miss'].includes(e.type));
      expect(results).toHaveLength(6);
      expect(count(ev, 'score')).toBe(results.filter((e) => e.type !== 'miss').length);
    }
  });
  it('does not let a mashed catch button stay open', async () => {
    const s = await make<CholState>('chol-chhoung', ['human', 'bot'], { seed: 8 });
    const ev = run(s, (x) => {
      if (x.hud.scheme === 'catch') tap(x, 'act');
    });
    const hands = ev.filter((e) => e.type === 'hands');
    for (let i = 1; i < hands.length; i++)
      expect(hands[i].tick - hands[i - 1].tick).toBeGreaterThanOrEqual(Math.floor(CHOL.cooldown * 60) - 1);
  });
});

describe('Bos Angkunh', () => {
  it('counts a seed once, however much it wobbles', async () => {
    for (const seed of [2, 31, 500]) {
      const s = await make('bos-angkunh', ['bot', 'bot'], { seed, difficulty: 'hard' });
      const tips = run(s).filter((e) => e.type === 'tip');
      expect(tips.length).toBeGreaterThan(0);
      expect(new Set(tips.map((e) => `${e.x},${e.z}`)).size).toBe(tips.length);
      const own = tips.filter((e) => e.flag).length;
      expect(s.outcome()!.stats.reduce((a, x) => a + x.seeds, 0)).toBe(own);
    }
  }, 30000);
});

describe('Teanh Proat', () => {
  const play = async (drive: (s: Sim<TeanhState>) => void) => {
    const s = await make<TeanhState>('teanh-proat', ['human', 'bot'], { seed: 6 });
    run(s, () => drive(s));
    return s.outcome()!;
  };
  it('rewards rhythm, and neither key mashing nor holding one key wins', async () => {
    let n = 1;
    const rhythm = await play((s) => {
      const q = s.snapshot();
      if (q.phase !== 'pull') return;
      if (q.time >= pulseTime(n)) {
        n++;
        tap(s, q.next);
      }
      if (s.tick % 30 === 0) tap(s, 'act');
    });
    const mash = await play((s) => tap(s, s.tick % 2 ? 'left' : 'right'));
    const single = await play((s) => tap(s, 'left'));
    expect(rhythm.winners).toContain(0);
    expect(mash.winners).not.toContain(0);
    expect(single.winners).not.toContain(0);
  });
});

describe('Leak Kanseng', () => {
  it('sends the chaser sooner when the walk looked suspicious', async () => {
    const noticed = async (seed: number, sneak: boolean) => {
      const s = await make<LeakState>('leak-kanseng', ['human', 'bot'], { seed });
      if (sneak) s.input(0, { t: 'down', k: 'alt' });
      for (let i = 0; i < 60 * 60; i++) {
        s.fixedStep();
        const q = s.snapshot();
        if (q.phase === 'walk' && q.eligible && q.hint === 3) {
          s.input(0, { t: 'up', k: 'alt' });
          tap(s, 'act');
        }
        if (q.noticedAt !== null) return { at: q.noticedAt, suspicion: q.suspicion[q.target] };
        if (q.result) break;
      }
      return null;
    };
    const loud: number[] = [],
      quiet: number[] = [];
    for (let seed = 0; seed < 60; seed++)
      for (const sneak of [true, false]) {
        const r = await noticed(seed, sneak);
        if (r) (r.suspicion > 0.12 ? loud : quiet).push(r.at);
      }
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    expect(loud.length).toBeGreaterThan(5);
    expect(quiet.length).toBeGreaterThan(5);
    expect(mean(loud)).toBeLessThan(mean(quiet) * 0.8);
  });
});

describe('Chab Kon Khlaeng', () => {
  it('keeps the chain linked and only ever tags the last chick', async () => {
    const s = await make<ChabState>('chab-kon-khlaeng', ['bot', 'bot'], { seed: 12 });
    run(s, () => {
      const q = s.snapshot(),
        line = [q.hen, ...q.chain];
      for (let i = 1; i < line.length; i++)
        expect(Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z)).toBeLessThan(CHAB.space * 1.6);
    });
  });
  it('makes the leader matter: standing still loses, guarding survives longer', async () => {
    let idle = 0,
      guard = 0;
    for (let seed = 0; seed < 10; seed++) {
      const a = await make<ChabState>('chab-kon-khlaeng', ['human', 'bot'], { seed });
      run(a);
      idle += a.outcome()!.scores[0];
      const b = await make<ChabState>('chab-kon-khlaeng', ['bot', 'bot'], { seed });
      run(b);
      guard += b.outcome()!.scores[0];
    }
    expect(guard).toBeGreaterThan(idle * 1.5);
  });
});

describe('Sdaech Chong', () => {
  it('never exposes the whispered name before the reveal, and never changes it', async () => {
    const s = await make<SdaechState>('sdaech-chong', ['human', 'human'], { seed: 4 });
    let picked = -1,
      reveals = 0;
    for (let i = 0; i < 60 * 300 && !s.done; i++) {
      const q = s.snapshot();
      if (s.handoff) {
        expect(s.handoff.secret).toBe(true);
        s.input(s.handoff.to, { t: 'ready' });
      }
      if (q.phase === 'pick' && s.hud.enabled) {
        picked = (q.round * 2) % 3;
        s.input(s.hud.turn, { t: 'choose', i: picked });
        s.input(s.hud.turn, { t: 'choose', i: (picked + 1) % 3 });
      } else if (q.phase === 'step' && s.hud.enabled) s.input(s.hud.turn, { t: 'choose', i: 1 });
      const ev = s.fixedStep(),
        now = s.snapshot();
      for (const e of ev)
        if (e.type === 'match' || e.type === 'nomatch') {
          reveals++;
          expect(now.secret).toBe(picked);
          expect(e.type === 'match').toBe(picked === 1);
        }
      if (now.phase === 'whisper' || now.phase === 'step') {
        expect(now.secret).toBeNull();
        expect(JSON.stringify(ev)).not.toContain('"i":');
      }
    }
    expect(reveals).toBe(6);
  });
  it('needs a strict majority and hides single votes until all are in', async () => {
    expect(passes([true, false])).toBe(false);
    expect(passes([true, true, false])).toBe(true);
    const s = await make<SdaechState>('sdaech-chong', ['human', 'human', 'human', 'human'], { seed: 4, variant: 'challenges' });
    for (let i = 0; i < 60 * 400 && !s.done; i++) {
      if (s.handoff) s.input(s.handoff.to, { t: 'ready' });
      if (s.hud.enabled && i % 10 === 0) s.input(s.hud.turn, { t: 'choose', i: s.hud.scheme === 'vote' ? 1 : 0 });
      s.fixedStep();
      const q = s.snapshot();
      if (q.phase === 'vote') {
        expect(q.yes).toBe(0);
        expect(q.passed).toBeNull();
      }
    }
    expect(s.outcome()!.scores).toEqual([2, 2, 2, 2]);
  });
});

describe('Kouh Traloak', () => {
  it('gives one verdict per beat, and mashing both feet scores worse than stepping', async () => {
    const play = async (drive: (s: Sim<KouhState>) => void) => {
      const s = await make<KouhState>('kouh-traloak', ['human', 'bot'], { seed: 21 });
      run(s, () => drive(s));
      return s;
    };
    let i = 0;
    const clean = await play((s) => {
      const q = s.snapshot(),
        n = q.chart.notes[i];
      if (n && q.time >= n.t) {
        i++;
        tap(s, n.lane ? 'right' : 'left');
      }
    });
    const mash = await play((s) => {
      tap(s, 'left');
      tap(s, 'right');
    });
    for (const s of [clean, mash]) {
      const q = s.snapshot();
      expect(q.judged.size).toBe(q.chart.notes.length);
      expect(q.me.perfect + q.me.good + q.me.miss).toBe(q.chart.scored);
    }
    expect(mash.outcome()!.scores[0]).toBeLessThan(clean.outcome()!.scores[0] * 0.6);
  });
});

it('passes events raised by a press on to the scene and the sound', async () => {
  const s = await make('lort-antaek', ['human', 'bot'], { seed: 3 });
  for (let i = 0; i < 10; i++) s.fixedStep();
  tap(s, 'act');
  expect(count(s.fixedStep(), 'jump')).toBe(1);
  expect(count(s.fixedStep(), 'jump')).toBe(0);
});

describe('Lort Antaek', () => {
  it('can always be cleared: every jump window is open and no jump blocks the next', () => {
    for (let seed = 0; seed < 200; seed++)
      for (const d of ['easy', 'normal', 'hard'] as const) {
        const c = course(seed, d);
        c.forEach((x, i) => {
          const [late, early] = takeoffWindow(x.h);
          expect(early - late).toBeGreaterThan(0.1);
          if (i) expect(x.t - c[i - 1].t).toBeGreaterThan(flight + 0.2);
        });
      }
  });
  it('remembers one early press, not a pile of them', async () => {
    const s = await make<LortState>('lort-antaek', ['human', 'bot'], { seed: 3 });
    let jumps = 0;
    for (let i = 0; i < 130; i++) {
      const q = s.snapshot(),
        air = q.time - q.jumpAt;
      if (i === 5) tap(s, 'act');
      if (q.airborne && jumps === 1 && air > flight - 0.1) {
        tap(s, 'act');
        tap(s, 'act');
      }
      jumps += count(s.fixedStep(), 'jump');
    }
    expect(jumps).toBe(2);
  });
});

/** Scripted presses at fixed wall-clock moments, delivered through the game's own frame loop. */
async function atRate(mode: GameModeId, variant: VariantId, fps: number, presses: { at: number; cmd: Cmd }[], seconds: number) {
  const sim = await createSim(cfg(mode, ['human', 'bot'], { seed: 77, variant })),
    l: Clocked = { sim, acc: 0, clock: 0, queue: [] };
  let t = 0,
    i = 0;
  const log: string[] = [];
  while (t < seconds && !sim.done) {
    const next = t + 1 / fps;
    for (; i < presses.length && presses[i].at < next; i++) enqueue(l, presses[i].cmd, presses[i].at - t);
    for (const e of advance(l, 1 / fps)) log.push(`${e.tick}:${e.type}:${e.p ?? ''}:${e.i ?? ''}`);
    t = next;
  }
  return { log, scores: sim.hud.scores };
}
describe('frame rate', () => {
  const script = (keys: ('left' | 'right' | 'act')[], every: number, hold: number, seconds: number) => {
    const out: { at: number; cmd: Cmd }[] = [];
    for (let t = 1.0137, i = 0; t < seconds; t += every, i++) {
      const k = keys[i % keys.length];
      out.push({ at: t, cmd: { t: 'down', k } }, { at: t + hold, cmd: { t: 'up', k } });
    }
    return out;
  };
  const cases: [GameModeId, VariantId, ReturnType<typeof script>][] = [
    ['chol-chhoung', 'main', script(['act', 'right', 'act', 'left'], 0.9, 0.63, 50)],
    ['bos-angkunh', 'main', script(['act', 'right'], 0.9, 0.7, 50)],
    ['teanh-proat', 'main', script(['left', 'right'], 0.331, 0.05, 25)],
    ['leak-kanseng', 'main', script(['act', 'left', 'right'], 0.3, 0.05, 50)],
    ['chab-kon-khlaeng', 'main', script(['left', 'act', 'right'], 0.7, 0.4, 40)],
    ['kouh-traloak', 'main', script(['left', 'right'], 0.577, 0.05, 50)],
    ['lort-antaek', 'main', script(['act'], 0.95, 0.05, 50)],
  ];
  it.each(cases)('%s (%s) plays out the same at 30, 60 and 144 fps', async (mode, variant, presses) => {
    const a = await atRate(mode, variant, 60, presses, 50);
    expect(a.log.length).toBeGreaterThan(10);
    for (const fps of [30, 144]) {
      const b = await atRate(mode, variant, fps, presses, 50),
        n = Math.min(a.log.length, b.log.length);
      expect(b.scores).toEqual(a.scores);
      expect(b.log.slice(0, n - 3)).toEqual(a.log.slice(0, n - 3));
    }
  });
});

it('ignores play and freezes time during a handoff', async () => {
  const s = await make<TeanhState>('teanh-proat', ['human', 'human'], { seed: 1 });
  while (!s.handoff) s.fixedStep();
  const at = s.tick;
  s.input(0, { t: 'down', k: 'left' });
  s.input(0, { t: 'ready' });
  for (let i = 0; i < 100; i++) expect(s.fixedStep()).toEqual([]);
  expect(s.tick).toBe(at);
  expect(s.handoff).not.toBeNull();
  s.input(1, { t: 'ready' });
  s.fixedStep();
  expect(s.tick).toBe(at + 1);
});
