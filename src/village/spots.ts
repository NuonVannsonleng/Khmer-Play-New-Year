import { type GameModeId, MODE_IDS } from '@/games/core/types';

/** Where each game is played in the village. `host` is where the friend who runs it stands. */
export interface Spot {
  mode: GameModeId;
  x: number;
  z: number;
  host: [number, number];
  sign: [number, number];
}
const at = (mode: GameModeId, x: number, z: number, hx: number, hz: number, sx: number, sz: number): Spot => ({
  mode,
  x,
  z,
  host: [x + hx, z + hz],
  sign: [x + sx, z + sz],
});
export const SPOTS: Record<GameModeId, Spot> = {
  'chol-chhoung': at('chol-chhoung', 0, 2.2, 0.75, -0.95, -1.05, -1.35),
  'bos-angkunh': at('bos-angkunh', 4.3, -2.2, 0.9, -0.9, -1.0, -1.35),
  'teanh-proat': at('teanh-proat', 7.9, 1.9, 1.2, -0.3, 0.6, -1.6),
  'leak-kanseng': at('leak-kanseng', -7.6, 1.2, -1.2, -0.3, -0.5, -1.6),
  'chab-kon-khlaeng': at('chab-kon-khlaeng', -7.4, 6.6, -1.2, 0.2, -0.9, -1.45),
  'sdaech-chong': at('sdaech-chong', 0, -5.6, 1.05, -0.6, -1.25, -1.05),
  'kouh-traloak': at('kouh-traloak', 4.6, 6.1, 1.15, 0.2, 0.9, -1.45),
  'lort-antaek': at('lort-antaek', -3.7, -2.2, -0.9, -0.9, 1.0, -1.35),
};
export const SPOT_LIST = MODE_IDS.map((m) => SPOTS[m]);
export const SPAWN = { x: 0, z: 9.2, yaw: Math.PI };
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
