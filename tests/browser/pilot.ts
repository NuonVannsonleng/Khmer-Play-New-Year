import type { Page } from 'playwright-core';
import { person } from '../person';
/** Plays like a person: watches the public state, then presses real keys. Returns when the match ends. */
export async function startPilot(page: Page) {
  await page.evaluate(`window.__person ??= ${person.toString()}`);
  await page.evaluate(() => {
    const w = window as any,
      K = w.khmerPlay;
    if (w.pilot) return;
    w.pilot = true;
    const codes: Record<string, string> = {
        act: 'Space',
        left: 'KeyA',
        right: 'KeyD',
        up: 'KeyW',
        down: 'KeyS',
        alt: 'ShiftLeft',
      },
      held = new Set<string>();
    const key = (k: string, on: boolean) => {
      if (on === held.has(k)) return;
      if (on) held.add(k);
      else held.delete(k);
      window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: codes[k], bubbles: true }));
    };
    const tap = (k: string) => {
      key(k, true);
      setTimeout(() => key(k, false), 25);
    };
    let last = 0,
      foot = 0,
      beat = -1,
      note = -1,
      jump = -1,
      hands = -1,
      seat = -1;
    const mem: Record<string, unknown> = { r: 4241 };
    const loop = () => {
      requestAnimationFrame(loop);
      const st = K.store.getState(),
        sim = K.director.match?.sim;
      if (!sim || w.pilotOff) return;
      if (st.status !== 'active') {
        held.forEach((k) => key(k, false));
        return;
      }
      const s = sim.snapshot(),
        h = sim.look(),
        now = performance.now(),
        mode = sim.cfg.mode;
      if (!h.enabled) return;
      const v = sim.cfg.variant;
      if (mode !== 'sdaech-chong' && (v === 'classic' || v === 'race')) {
        const o = w.__person(mem, s, h, mode, v, sim.tick / 60);
        for (const k in o.hold) key(k, o.hold[k]);
        for (const k of o.tap) tap(k);
        return;
      }
      if (mode === 'chol-chhoung') {
        if (h.scheme === 'aim') {
          if (!s.charging && s.pt > 0.5) {
            tap(s.catchZ[s.catcher] < 0 ? 'right' : 'left');
            key('act', true);
          } else if (s.charging && s.aim.power > 0.66) key('act', false);
        } else {
          // step under the cloth the way a person would: watch it, move, then close the hands
          const gap = s.live && s.landZ !== null ? s.landZ - s.catchZ[s.catcher] : 0;
          key('right', gap > 0.12);
          key('left', gap < -0.12);
          const t = (Math.abs(s.side * 4.35 - s.ball.x) - 0.2) / Math.max(1, Math.abs(s.ball.vx ?? 8));
          if (s.live && t < 0.16 && hands !== s.throwNo) {
            hands = s.throwNo;
            key('act', false);
            tap('act');
          }
        }
      } else if (mode === 'bos-angkunh') {
        if (s.phase === 'aim' && !s.charging && s.pt > 0.3) key('act', true);
        else if (s.charging && s.power > 0.7) key('act', false);
      } else if (mode === 'teanh-proat') {
        const n = Math.floor(s.pulse + 0.12);
        if (n !== beat) {
          beat = n;
          tap(s.next);
          if (s.clean >= 5) tap('act');
        }
      } else if (mode === 'leak-kanseng') {
        if (h.scheme === 'sprint') {
          key('alt', false);
          if (now - last > 190) {
            last = now;
            tap(s.nextFoot ?? (foot++ % 2 ? 'left' : 'right'));
          }
        } else {
          key('alt', true);
          if (s.eligible && s.hint !== seat && s.moods[s.hint] === 'calm' && s.phase === 'walk') {
            tap('act');
            seat = s.hint;
          }
        }
      } else if (mode === 'chab-kon-khlaeng') {
        const t = s.chain[3],
          dx = (s.hawk.x + t.x) / 2 - s.hen.x,
          dz = (s.hawk.z + t.z) / 2 - s.hen.z;
        key('right', dx > 0.15);
        key('left', dx < -0.15);
        key('down', dz > 0.15);
        key('up', dz < -0.15);
        if (s.hawkPhase === 'dash' && now - last > 500) {
          last = now;
          tap('act');
        }
      } else if (mode === 'sdaech-chong') {
        if (now - last > 700) {
          last = now;
          if (h.scheme === 'echo') tap(s.sequence[s.entered.length]);
          else {
            const b = [...document.querySelectorAll<HTMLButtonElement>('.in-match button.hud-card')].filter((x) =>
              x.className.includes('min-h-16'),
            );
            b[Math.floor(Math.random() * Math.min(2, b.length))]?.click();
          }
        }
      } else if (mode === 'kouh-traloak') {
        const n = s.chart.notes.find((x: any) => !s.judged.has(x.id));
        if (n && n.id !== note && s.time > n.t - 0.01) {
          note = n.id;
          tap(s.claps ? 'act' : n.lane ? 'right' : 'left');
        }
      } else if (mode === 'lort-antaek') {
        const c = s.course[s.index];
        if (c && s.index !== jump && s.time > c.t - (w.ideal ?? 0.33)) {
          jump = s.index;
          tap('act');
        } else if (s.index < jump) jump = -1;
      }
    };
    requestAnimationFrame(loop);
    new MutationObserver(() => {}).observe(document.body, { childList: true });
  });
}
