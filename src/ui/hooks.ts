import { useEffect, useRef, useState } from 'react';
import { type CopyKey, translate } from '@/i18n';
import type { Msg, Player } from '@/games/core/types';
import { usePrefs } from '@/store/prefs';
import { getDirector, useSession } from '@/store/session';

export type T = (k: CopyKey, p?: Record<string, string | number>) => string;
export const useT = (): T => {
  const l = usePrefs((s) => s.locale);
  return (k, p) => translate(l, k, p);
};
/** Numbers under `p` in a game message are player indexes; turn them into names at the last moment. */
export const say = (t: T, m: Msg, players: Player[]) =>
  t(m.k, m.p && typeof m.p.p === 'number' ? { ...m.p, p: players[m.p.p]?.displayName ?? '' } : m.p);
/** Run a callback on every rendered frame of the shared clock. */
export function useFrameSync(f: (dt: number) => void) {
  const r = useRef(f);
  useEffect(() => {
    r.current = f;
  });
  const st = useSession((s) => s.stage);
  useEffect(() => getDirector()?.subscribe((dt) => r.current(dt)), [st]);
}
export function useMedia(q: string) {
  const [m, set] = useState(false);
  useEffect(() => {
    const x = window.matchMedia(q),
      f = () => set(x.matches);
    f();
    x.addEventListener('change', f);
    return () => x.removeEventListener('change', f);
  }, [q]);
  return m;
}
