import { type GameModeId, MODE_IDS } from '@/games/core/types';
import { placeOf } from './map';

/** Where each game is joined. `host` is where the friend who runs it stands. */
export interface Spot {
  mode: GameModeId;
  x: number;
  z: number;
  host: [number, number];
  sign: [number, number];
}
/** Offsets that suit one game's prop better than the usual arrangement: host x, z, sign x, z. */
const SET: Partial<Record<GameModeId, [number, number, number, number]>> = {
  'teanh-proat': [1.2, -0.3, 0.6, -1.6],
  'leak-kanseng': [-1.2, -0.3, -0.5, -1.6],
  'sdaech-chong': [1.05, -0.6, -1.25, -1.05],
  'kouh-traloak': [1.15, 0.2, 0.9, -1.45],
  'ram-kaoey': [1.2, -0.7, -1.05, -1.35],
};
const spot = (mode: GameModeId): Spot => {
  const p = placeOf(mode),
    [hx, hz, sx, sz] = SET[mode] ?? [0.95, -0.9, -1.05, -1.35],
    // on the green, a little nearer to where everyone arrives
    z = p.id === 'green' ? p.z + 2.2 : p.z;
  return { mode, x: p.x, z, host: [p.x + hx, z + hz], sign: [p.x + sx, z + sz] };
};
export const SPOTS = Object.fromEntries(MODE_IDS.map((m) => [m, spot(m)])) as Record<GameModeId, Spot>;
export const SPOT_LIST = MODE_IDS.map((m) => SPOTS[m]);
export const SPAWN = { x: 0, z: 7.4, yaw: Math.PI };
/** Further than this and you are brought close first, so nobody has to walk for a minute. */
export const FAR = 24;
/** Where you arrive: just south of the circle, facing it. */
export const arrival = (s: Spot) => ({ x: s.x, z: s.z + 5.2 });
/** Close enough to join. Leaving needs a slightly larger distance, so the card does not flicker. */
export const JOIN = { enter: 1.75, leave: 2.15 };
export function nearest(x: number, z: number, current: GameModeId | null): GameModeId | null {
  let best: GameModeId | null = null,
    bd = JOIN.enter;
  for (const s of SPOT_LIST) {
    const d = Math.hypot(x - s.x, z - s.z);
    if (s.mode === current && d < JOIN.leave && !best) {
      best = s.mode;
      bd = Math.min(d, JOIN.enter);
    } else if (d < bd) {
      best = s.mode;
      bd = d;
    }
  }
  return best;
}
