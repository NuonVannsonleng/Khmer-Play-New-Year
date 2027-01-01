import { type Rng, rng } from '../core/rng';
import type { Difficulty } from '../core/types';
export const RULES = {
  bpm: 104,
  length: 40,
  perfect: 0.055,
  good: 0.12,
  pts: { perfect: 100, good: 60, miss: 0 },
  multEvery: 8,
  multMax: 4,
  lead: 1.0,
  count: 4,
  course: 12.2,
} as const;
export interface Note {
  id: number;
  t: number;
  lane: 0 | 1;
  practice: boolean;
  phrase: number;
  pos: number;
}
export interface Chart {
  notes: Note[];
  end: number;
  scored: number;
  phrases: { t: number; beat: number }[];
}
export type Grade = 'perfect' | 'good' | 'miss';
export const gradeOf = (err: number, wide = 0): Grade =>
  Math.abs(err) <= RULES.perfect + wide * 0.4 ? 'perfect' : Math.abs(err) <= RULES.good + wide ? 'good' : 'miss';
export const multiplier = (streak: number) => Math.min(RULES.multMax, 1 + Math.floor(streak / RULES.multEvery));
/** Bars of four beats in half-beat slots: L, R or a rest. Steps, then rests, then syncopation. */
const BARS = [
  ['L.R.L.R.', 'L.R.L.R.'],
  ['L.R.L...', 'L...R.L.', 'L.R...R.'],
  ['L.RLR.L.', 'LR.LR.L.', 'L.R.LRL.', 'R.LR.LR.'],
];
const DENSE = ['LRLRL.R.', 'L.RLRLR.', 'LR.LRLR.'];
export function raceChart(seed: number, d: Difficulty): Chart {
  const r: Rng = rng(seed, 'chart'),
    beat = 60 / (RULES.bpm * (d === 'easy' ? 0.88 : d === 'hard' ? 1.1 : 1)),
    notes: Note[] = [];
  let id = 0;
  const t0 = RULES.lead + RULES.count * beat;
  for (let i = 0; i < RULES.count; i++)
    notes.push({ id: id++, t: RULES.lead + i * beat, lane: (i % 2) as 0 | 1, practice: true, phrase: 0, pos: 0 });
  const bars = Math.floor(RULES.length / (beat * 4));
  for (let b = 0; b < bars; b++) {
    const p = b / bars,
      set = p < 0.25 ? BARS[0] : p < 0.55 ? BARS[1] : d === 'easy' ? BARS[1] : p > 0.82 && d === 'hard' ? DENSE : BARS[2],
      flip = r() < 0.3 && p > 0.3,
      bar = r.pick(set);
    for (let k = 0; k < 8; k++) {
      const c = bar[k];
      if (c === '.') continue;
      notes.push({
        id: id++,
        t: t0 + b * 4 * beat + k * beat * 0.5,
        lane: ((c === 'L') !== flip ? 0 : 1) as 0 | 1,
        practice: false,
        phrase: p < 0.25 ? 0 : p < 0.55 ? 1 : 2,
        pos: 0,
      });
    }
  }
  return {
    notes,
    end: t0 + RULES.length + 0.6,
    scored: notes.filter((n) => !n.practice).length,
    phrases: [{ t: RULES.lead, beat }],
  };
}
/** Slow demonstration, then three seven-clap phrases, each faster, each after a two-beat breath. */
export function clapChart(d: Difficulty): Chart {
  const tempo = d === 'easy' ? [66, 76, 88] : d === 'hard' ? [88, 108, 128] : [76, 92, 110],
    notes: Note[] = [],
    phrases: Chart['phrases'] = [];
  let id = 0,
    t = 1.6;
  [58, ...tempo, ...tempo].forEach((bpm, p) => {
    const beat = 60 / bpm;
    phrases.push({ t, beat });
    for (let i = 0; i < 7; i++) notes.push({ id: id++, t: t + i * beat, lane: 0, practice: p === 0, phrase: p, pos: i });
    t += (7 + 2) * beat;
  });
  return { notes, end: t - 0.6, scored: notes.filter((n) => !n.practice).length, phrases };
}
/** One slow try, then the same seven places twice at a single steady pace. Accuracy is the score. */
export function classicChart(d: Difficulty): Chart {
  const beat = 60 / { easy: 60, normal: 72, hard: 86 }[d],
    notes: Note[] = [],
    phrases: Chart['phrases'] = [];
  let id = 0,
    t = 1.8;
  for (let p = 0; p < 3; p++) {
    const b = p ? beat : 60 / 50;
    phrases.push({ t, beat: b });
    for (let i = 0; i < 7; i++) notes.push({ id: id++, t: t + i * b, lane: 0, practice: p === 0, phrase: p, pos: i });
    t += 9 * b;
  }
  return { notes, end: t - 1, scored: 14, phrases };
}
export interface Played {
  t: number;
  id: number;
  grade: Grade;
}
const SKILL: Record<Difficulty, { perfect: number; miss: number }> = {
  easy: { perfect: 0.4, miss: 0.17 },
  normal: { perfect: 0.58, miss: 0.09 },
  hard: { perfect: 0.78, miss: 0.035 },
};
export function botPlays(seed: number, d: Difficulty, c: Chart): Played[] {
  const r = rng(seed, 'bot'),
    k = SKILL[d];
  return c.notes
    .map((n) => {
      const x = r(),
        grade: Grade = n.practice || x < k.perfect ? 'perfect' : x > 1 - k.miss ? 'miss' : 'good';
      return {
        id: n.id,
        grade,
        t: n.t + (grade === 'miss' ? RULES.good : grade === 'good' ? r.range(0.06, 0.1) * r.sign() : r.range(-0.03, 0.03)),
      };
    })
    .sort((a, b) => a.t - b.t);
}
