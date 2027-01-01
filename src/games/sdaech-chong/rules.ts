import type { CopyKey } from '@/i18n/en';
import { type Rng, rng } from '../core/rng';
import type { Btn, Difficulty } from '../core/types';
export const RULES = { rounds: 6, perform: 15, cycles: 2, echoRounds: 5, echoStart: 3, whisper: 1.7, reveal: 2.9 } as const;
/** Sixteen short party prompts. Each works seated or standing, with no camera, no microphone and no forfeit. */
export const DECREES: CopyKey[] = [
  'decree.1',
  'decree.2',
  'decree.3',
  'decree.4',
  'decree.5',
  'decree.6',
  'decree.7',
  'decree.8',
  'decree.9',
  'decree.10',
  'decree.11',
  'decree.12',
  'decree.13',
  'decree.14',
  'decree.15',
  'decree.16',
  'decree.17',
  'decree.18',
];
/** Strict majority of everyone except the performer. */
export const passes = (votes: boolean[]) => votes.filter(Boolean).length * 2 > votes.length;
export const ECHO: Btn[] = ['up', 'left', 'right', 'down'];
export const echoSequence = (r: Rng, n: number): Btn[] => {
  const o: Btn[] = [];
  while (o.length < n) {
    const b = r.pick(ECHO);
    if (o[o.length - 1] !== b || r() < 0.2) o.push(b);
  }
  return o;
};
export const exactMatches = (a: Btn[], b: Btn[]) => a.filter((x, i) => b[i] === x).length;
export const ECHO_SKILL: Record<Difficulty, number> = { easy: 0.74, normal: 0.86, hard: 0.95 };
/** Two different prompts per turn, no repeats until the deck runs out. */
export function dealDecrees(seed: number, turns: number): [number, number][] {
  const r = rng(seed, 'decrees');
  let deck: number[] = [];
  const draw = () => {
    if (!deck.length) {
      deck = DECREES.map((_, i) => i);
      for (let i = deck.length - 1; i > 0; i--) {
        const j = r.int(i + 1);
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
    }
    return deck.pop()!;
  };
  return Array.from({ length: turns }, () => {
    const a = draw();
    let b = draw();
    if (b === a) b = (a + 1) % DECREES.length;
    return [a, b];
  });
}
/** Everyone at the courtyard. Whoever is not playing can be the King or step forward. */
const FRIENDS = ['dara', 'vannak', 'sreypov', 'rith', 'bopha', 'sokha', 'maly', 'chan', 'veha'] as const;
export const roles = (players: { avatar: string }[]) => {
  const free = FRIENDS.filter((f) => !players.some((p) => p.avatar === f));
  return { king: free[0], three: free.slice(1, 4) };
};
