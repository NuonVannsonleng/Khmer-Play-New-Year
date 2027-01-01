'use client';
import { useEffect, useRef, useState } from 'react';
import type { KouhSim } from '@/games/kouh-traloak/sim';
import type { CopyKey } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { getDirector } from '@/store/session';
import { useFrameSync, useT } from './hooks';

const AHEAD = 1.7;
/** Flat lanes drawn from simulation time. Shape and side carry the cue as well as colour. */
export function Beats({ claps }: { claps: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null),
    t = useT(),
    night = usePrefs((s) => s.theme === 'night'),
    [pos, setPos] = useState(0),
    last = useRef(0),
    flash = useRef<{ at: number; lane: number; g: string } | null>(null),
    seen = useRef(0);
  useEffect(() => {
    const c = ref.current!,
      f = () => {
        const r = c.getBoundingClientRect(),
          d = Math.min(2, window.devicePixelRatio || 1);
        c.width = Math.max(1, r.width * d);
        c.height = Math.max(1, r.height * d);
      };
    f();
    const o = new ResizeObserver(f);
    o.observe(c);
    return () => o.disconnect();
  }, []);
  useFrameSync((dt) => {
    const sim = getDirector()?.match?.sim as KouhSim | undefined,
      c = ref.current,
      x = c?.getContext('2d');
    if (!sim || !c || !x || !('chart' in sim.snapshot())) return;
    const s = sim.snapshot(),
      d = Math.min(2, window.devicePixelRatio || 1),
      W = c.width / d,
      H = c.height / d;
    x.setTransform(d, 0, 0, d, 0, 0);
    x.clearRect(0, 0, W, H);
    if (s.nextPos !== last.current) {
      last.current = s.nextPos;
      setPos(s.nextPos);
    }
    if (s.judged.size !== seen.current) {
      seen.current = s.judged.size;
      if (s.judged.size) flash.current = { at: 0, lane: s.me.lastLane, g: s.me.lastGrade };
    }
    if (flash.current) flash.current.at += dt;
    const ink = night ? '#f4eee4' : '#1a1817',
      line = night ? '#4a4f5a' : '#cfc2ae',
      L = '#c83e37',
      R = night ? '#7ea6de' : '#1f3a5f',
      F = flash.current;
    const glow = F && F.at < 0.28 ? 1 - F.at / 0.28 : 0,
      notes = s.chart.notes;
    if (claps) {
      const n = notes.find((k) => !s.judged.has(k.id)),
        cx = W / 2,
        cy = H / 2,
        r = Math.min(W, H) * 0.24;
      x.lineWidth = 5;
      x.strokeStyle = ink;
      x.beginPath();
      x.arc(cx, cy, r, 0, 7);
      x.stroke();
      if (glow && F!.g !== 'miss') {
        x.globalAlpha = glow;
        x.fillStyle = F!.g === 'perfect' ? '#c49a3a' : '#2c6b46';
        x.beginPath();
        x.arc(cx, cy, r - 2, 0, 7);
        x.fill();
        x.globalAlpha = 1;
      }
      if (n) {
        const k = Math.max(0, Math.min(1, (n.t - s.time) / 1.0));
        x.strokeStyle = L;
        x.lineWidth = 6;
        x.beginPath();
        x.arc(cx, cy, r + k * (Math.min(W, H) * 0.49 - r), 0, 7);
        x.stroke();
        x.fillStyle = ink;
        x.font = `600 ${Math.round(r * 0.9)}px 'Outfit Variable', sans-serif`;
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillText(String(n.pos + 1), cx, cy + 2);
      }
      return;
    }
    const hit = H - 34,
      px = (hit - 8) / AHEAD,
      lw = W / 2;
    x.strokeStyle = line;
    x.lineWidth = 1;
    x.beginPath();
    x.moveTo(W / 2, 0);
    x.lineTo(W / 2, H);
    x.stroke();
    const ph = s.chart.phrases[0];
    for (let b = Math.ceil((s.time - ph.t) / ph.beat); b * ph.beat + ph.t < s.time + AHEAD; b++) {
      const y = hit - (b * ph.beat + ph.t - s.time) * px;
      x.globalAlpha = 0.55;
      x.beginPath();
      x.moveTo(6, y);
      x.lineTo(W - 6, y);
      x.stroke();
      x.globalAlpha = 1;
    }
    for (const lane of [0, 1]) {
      const cx = lw * (lane + 0.5);
      if (glow && F!.lane === lane) {
        x.globalAlpha = glow * 0.5;
        x.fillStyle = F!.g === 'perfect' ? '#c49a3a' : F!.g === 'good' ? '#2c6b46' : '#8c8378';
        x.fillRect(lane * lw + 2, hit - 30, lw - 4, 60);
        x.globalAlpha = 1;
      }
      x.strokeStyle = ink;
      x.lineWidth = 3;
      x.beginPath();
      x.arc(cx, hit, 19, 0, 7);
      x.stroke();
    }
    for (const n of notes) {
      if (n.t > s.time + AHEAD) break;
      const done = s.judged.get(n.id);
      if ((done && done !== 'miss') || n.t < s.time - 0.25) continue;
      const y = hit - (n.t - s.time) * px,
        cx = lw * (n.lane + 0.5);
      x.globalAlpha = done === 'miss' ? 0.25 : 1;
      x.fillStyle = n.lane ? R : L;
      x.beginPath();
      x.arc(cx, y, 16, Math.PI, 0);
      x.closePath();
      x.fill();
      x.beginPath();
      x.roundRect(cx - 16, y - 1, 32, 8, 3);
      x.fill();
      x.globalAlpha = 1;
    }
  });
  return (
    <div className="hud-card flex w-full flex-col items-stretch overflow-hidden">
      <canvas
        ref={ref}
        aria-hidden
        className="h-[132px] w-full md:h-[min(46vh,400px)]"
        style={claps ? { height: 168 } : undefined}
      />
      {claps && (
        <p className="border-t border-line px-3 py-2 text-center font-semibold">
          <span className="text-soft tabular-nums">{pos + 1}/7 </span>
          {t(`claps.${pos + 1}` as CopyKey)}
        </p>
      )}
    </div>
  );
}
