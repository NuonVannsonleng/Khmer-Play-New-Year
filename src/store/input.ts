import type { Btn } from '@/games/core/types';
import { session, useSession } from './session';

const KEYS: Record<string, Btn> = {
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  Space: 'act',
  ShiftLeft: 'alt',
  ShiftRight: 'alt',
};
const typing = (e: EventTarget | null) =>
  e instanceof HTMLElement && (e.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.tagName));
/** Keyboard becomes the same semantic buttons as touch and pointer. Repeats are dropped here. */
export function listenKeys(): () => void {
  const held = new Set<Btn>();
  const down = (e: KeyboardEvent) => {
    if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    const s = useSession.getState();
    if (s.input !== 'key' && (KEYS[e.code] || e.code === 'Tab')) useSession.setState({ input: 'key' });
    if (e.code === 'Escape') {
      if (s.screen === 'match' && !s.overlay && (s.status === 'active' || s.status === 'countdown')) {
        e.preventDefault();
        session.pause();
      }
      return;
    }
    if (s.screen !== 'match' || s.status !== 'active' || s.overlay) return;
    if (
      /^(Digit|Numpad)[1-3]$/.test(e.code) &&
      s.hud?.enabled &&
      ['choose', 'decree', 'vote', 'perform'].includes(s.hud.scheme)
    ) {
      if (!e.repeat) session.send({ t: 'choose', i: Number(e.code.slice(-1)) - 1 });
      return;
    }
    const k = KEYS[e.code];
    if (!k) return;
    if (k === 'act' && e.target instanceof HTMLButtonElement) return;
    e.preventDefault();
    if (e.repeat || held.has(k)) return;
    held.add(k);
    session.send({ t: 'down', k }, e.timeStamp || undefined);
  };
  const up = (e: KeyboardEvent) => {
    const k = KEYS[e.code];
    if (!k || !held.delete(k)) return;
    session.send({ t: 'up', k }, e.timeStamp || undefined);
  };
  const clear = () => {
    held.forEach((k) => session.send({ t: 'up', k }));
    held.clear();
  };
  const hide = () => {
    clear();
    if (document.hidden) session.pause(true);
  };
  const ptr = (e: PointerEvent) => {
    const t = e.pointerType === 'touch' ? 'touch' : 'mouse';
    if (useSession.getState().input !== t) useSession.setState({ input: t });
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', hide);
  window.addEventListener('pointerdown', ptr, true);
  return () => {
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
    window.removeEventListener('blur', clear);
    document.removeEventListener('visibilitychange', hide);
    window.removeEventListener('pointerdown', ptr, true);
  };
}
