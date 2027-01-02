import { isGirl, type MatchConfig, type Player } from '@/games/core/types';
import type { CopyKey } from '@/i18n';
import { useNet } from '@/net/online';
import { useSession } from '@/store/session';

/** Girls against boys, when that is how the sides came out. */
export function teamNames(players: Pick<Player, 'avatar' | 'team'>[]): [CopyKey, CopyKey] {
  const all = (k: number, girl: boolean) => players.every((p) => p.team !== k || isGirl(p.avatar) === girl);
  if (all(0, true) && all(1, false)) return ['team.girls', 'team.boys'];
  if (all(0, false) && all(1, true)) return ['team.boys', 'team.girls'];
  return ['team.a', 'team.b'];
}
/** Friends playing in pairs at the same time: how the two sides stand together. */
export function useGroup(): { won: [number, number]; open: number; names: [CopyKey, CopyKey] } | null {
  const game = useSession((s) => (s.cfg?.online ? s.cfg.matchId : null)),
    room = useNet((s) => s.room),
    g = room?.games.find((x) => x.cfg.matchId === game),
    u = room?.groups.find((x) => x.id === g?.group);
  if (!room || !g || !u) return null;
  return { ...u, names: teamNames(room.games.filter((x) => x.group === u.id).flatMap((x) => (x.cfg as MatchConfig).players)) };
}
