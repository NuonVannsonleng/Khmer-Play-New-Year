import type { Difficulty, GameEvent, GameModeId, MatchConfig, Player, Sim, VariantId } from '@/games/core/types';
const AV = ['dara', 'sreypov', 'vannak', 'rith', 'bopha', 'sokha', 'maly', 'chan', 'veha'] as const;
export const players = (kinds: ('human' | 'bot')[]): Player[] =>
  kinds.map((kind, i) => ({
    id: `p${i}`,
    displayName: `P${i}`,
    avatar: AV[i % AV.length],
    team: (i % 2) as 0 | 1,
    kind,
    ready: true,
  }));
export const cfg = (
  mode: GameModeId,
  kinds: ('human' | 'bot')[],
  o: Partial<{ seed: number; difficulty: Difficulty; variant: VariantId; practice: boolean; assist: boolean }> = {},
): MatchConfig => ({
  matchId: 't',
  mode,
  variant: o.variant ?? 'main',
  players: players(kinds),
  difficulty: o.difficulty ?? 'normal',
  assist: o.assist ?? false,
  practice: o.practice ?? false,
  seed: o.seed ?? 1234,
});
/** Step until done or the limit. `drive` may send input before each tick, which is how a scripted person plays. */
export function run<T extends Sim>(sim: T, drive?: (s: T) => void, limit = 60 * 600): GameEvent[] {
  const log: GameEvent[] = [];
  for (let i = 0; i < limit && !sim.done; i++) {
    if (sim.handoff) sim.input(sim.handoff.to, { t: 'ready' });
    drive?.(sim);
    log.push(...sim.fixedStep());
  }
  return log;
}
export const count = (ev: GameEvent[], t: string) => ev.filter((e) => e.type === t).length;
