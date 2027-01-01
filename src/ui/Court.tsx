'use client';
import { useEffect, useRef } from 'react';
import { getDirector, session, useSession } from '@/store/session';

/** The court itself is a control: drag back to aim, tap to catch or jump. */
export function CourtInput() {
  const hud = useSession((s) => s.hud),
    mode = useSession((s) => s.cfg?.mode),
    status = useSession((s) => s.status),
    drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const scheme = hud?.scheme,
    on = status === 'active' && !!hud?.enabled,
    aim = scheme === 'aim' || scheme === 'flick' || scheme === 'throw',
    tap = scheme !== undefined && ['catch', 'jump', 'clap', 'sit', 'guard'].includes(scheme);
  const pull = (e: React.PointerEvent, phase: 'move' | 'end' | 'cancel') => {
    const d = getDirector(),
      s = drag.current;
    if (!d || !s) return;
    const g = d.ground(e.clientX - s.x, e.clientY - s.y);
    const side = mode === 'chol-chhoung' ? ((d.match?.sim.snapshot() as { side: number } | undefined)?.side ?? 1) : 0;
    session.send({ t: 'drag', phase, x: side ? -side * g.x : g.z, y: side ? g.z : g.x }, e.timeStamp);
  };
  useEffect(() => {
    if (!on || !aim) drag.current = null;
  }, [on, aim]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.code === 'Backspace' && drag.current) {
        drag.current = null;
        session.send({ t: 'drag', phase: 'cancel', x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  return (
    <div
      className={`absolute inset-0 z-10 ${on && aim ? 'cursor-grab active:cursor-grabbing' : ''}`}
      style={{ touchAction: 'none' }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (!on || e.button > 0) return;
        if (tap) {
          session.send({ t: 'down', k: 'act' }, e.timeStamp);
          session.send({ t: 'up', k: 'act' }, e.timeStamp);
          return;
        }
        if (aim && !drag.current) {
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }
      }}
      onPointerMove={(e) => {
        if (drag.current?.id === e.pointerId) pull(e, 'move');
      }}
      onPointerUp={(e) => {
        if (drag.current?.id === e.pointerId) {
          pull(e, 'end');
          drag.current = null;
        }
      }}
      onPointerCancel={(e) => {
        if (drag.current?.id === e.pointerId) {
          pull(e, 'cancel');
          drag.current = null;
        }
      }}
    />
  );
}
