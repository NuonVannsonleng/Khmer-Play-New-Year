import * as THREE from 'three';
import { badge, branch, dropBadge, Reach } from '@/scene/festkit';
import { P } from '@/scene/pose';
import { groundRing } from '@/scene/props';
import { castList, chalk, damp, type GameView, type Shot, sides, v3, type ViewFactory } from '@/scene/view';
import { SLOEK, type SloekSim } from './classic';

export const createView: ViewFactory<SloekSim> = async (ctx, sim) => {
  const root = ctx.root,
    big = ctx.cfg.players.length > 2,
    N = sim.line,
    two = big ? sides(ctx.cfg, N) : null,
    ids = castList(ctx.cfg, 9),
    acts = await Promise.all(
      (two ? [...two[0], ...two[1], 'veha' as const] : ids).map((id, i) => ctx.actor(id, big ? N < 6 && i % N < 2 : i < 2)),
    );
  acts.forEach((a) => root.add(a.group));
  /** everybody on each side; in teams the people stand first, in their own order */
  const all = two
      ? [acts.slice(0, N), acts.slice(N, N * 2)]
      : [
          [acts[0], acts[2], acts[3], acts[4]],
          [acts[1], acts[5], acts[6], acts[7]],
        ],
    size = [0, 1].map((k) => ctx.cfg.players.filter((p) => p.team === k).length),
    chief = acts[acts.length - 1],
    /** the one who runs for this side now */
    lead = (k: number) => (big ? all[k][sim.snapshot().number % Math.max(1, size[k])] : all[k][0]);
  const run = [lead(0), lead(1)],
    others = (k: number) => all[k].filter((a) => a !== run[k]);
  chief.teleport(0, -3.5, 0).play('idle', { fade: 0 });
  const H = SLOEK.home,
    hands = new Map(acts.map((a) => [a, new Reach(a)])),
    leaves = branch(),
    spot = groundRing(SLOEK.reach - 0.05, SLOEK.reach, '#fff3dc', 0.7),
    you = groundRing(0.3, 0.38, '#ffd24a', 0.95),
    safe = [-1, 1].map((s) => {
      const c = chalk(s * (H - 0.15), -2.7, s * (H - 0.15), 2.7, 0.07, '#f6ead8', 0.9);
      root.add(c);
      return c;
    });
  root.add(leaves, spot, you);
  const tags = [0, 1].flatMap((t) =>
    Array.from({ length: N }, (_, n) => {
      const b = badge(String(n + 1), t ? '#c83e37' : '#1f3a5f');
      b.position.set((t ? 1 : -1) * (H + 0.35), 1.95, sim.lineZ(n));
      b.scale.setScalar(0.34);
      root.add(b);
      return { b, t, n };
    }),
  );
  const calls = Array.from({ length: N }, (_, n) => {
    const b = badge(String(n + 1), '#b98a35');
    b.position.set(0, 2.25, -3.5);
    b.visible = false;
    root.add(b);
    return b;
  });
  /** the side the person here runs for, or -1 while they wait in the line */
  const s2 = () => (big ? sim.snapshot().who.indexOf(sim.eyes) : sim.eyes),
    seat = ctx.cfg.players.map((p, i) => ctx.cfg.players.slice(0, i).filter((q) => q.team === p.team).length),
    mine = () => (big ? all[ctx.cfg.players[sim.eyes].team ?? 0][seat[sim.eyes]] : run[sim.eyes]);
  let called = 0;
  /** the three who stay in line fill the places around the runner */
  const line = (snap: boolean, dt: number) => {
    const num = sim.snapshot().number;
    [0, 1].forEach((t) => {
      const s = t ? 1 : -1,
        free = Array.from({ length: N }, (_, n) => n).filter((n) => n !== num);
      others(t).forEach((a, k) => {
        const x = s * (H + 0.35),
          z = sim.lineZ(free[k]);
        if (snap) a.teleport(x, z, (-s * Math.PI) / 2).play(k % 2 ? 'ready' : 'clapLoop', { fade: 0 });
        else {
          a.pos.z += (z - a.pos.z) * damp(5, dt);
          a.pos.x += (x - a.pos.x) * damp(5, dt);
          a.turnTo((-s * Math.PI) / 2, dt);
          a.modify = null;
          hands.get(a)!.rest(dt);
        }
      });
    });
  };
  line(true, 0);
  return {
    events(ev) {
      for (const e of ev) {
        const a = e.p !== undefined && e.p >= 0 ? run[e.p] : null;
        if (e.type === 'ask') {
          chief.play('whisper', { fade: 0.2 });
          const s = sim.snapshot();
          [run[0], run[1]] = [lead(0), lead(1)];
          run.forEach((q, i) => {
            q.play('ready', { fade: 0.2 });
            q.mood = 'focus';
            q.teleport(s.r[i].x + (i ? 0.35 : -0.35), s.r[i].z, i ? -Math.PI / 2 : Math.PI / 2);
          });
          [...others(0), ...others(1)].forEach((q, i) => q.play(i % 2 ? 'ready' : 'clapLoop', { fade: 0.3 }));
        } else if (e.type === 'called') {
          called = 1.8;
          chief.play('cheer', { fade: 0.12, restart: true, then: 'idle' });
          chief.mood = 'laugh';
        } else if (e.type === 'grab') {
          a!.mood = 'laugh';
          run[1 - e.p!].mood = 'oh';
          ctx.world.puff(a!.pos.x, a!.pos.z, 7, 1);
        } else if (e.type === 'win' || e.type === 'tagged') {
          const w = e.p!;
          run[w].play('cheer', { fade: 0.2 }).mood = 'laugh';
          run[1 - w].play(e.type === 'tagged' ? 'tagged' : 'groan', { fade: 0.15, then: 'laugh' }).mood = 'oh';
          others(w).forEach((q) => q.play('cheer', { fade: 0.25 }));
          ctx.world.celebrate(run[w].pos.x, 1.9, run[w].pos.z);
        }
      }
    },
    update(dt, _a, t) {
      const s = sim.snapshot(),
        over = s.phase === 'over';
      s.r.forEach((r, i) => {
        const a = run[i];
        if (!over) {
          const wait = s.phase === 'call' ? (i ? 0.35 : -0.35) : 0;
          a.pos.x += (r.x + wait - a.pos.x) * damp(24, dt);
          a.pos.z += (r.z - a.pos.z) * damp(24, dt);
          const sp = Math.hypot(r.vx, r.vz),
            o = run[1 - i].pos;
          if (sp > 0.5) {
            a.turnTo(Math.atan2(r.vx, r.vz), dt, 13);
            a.walk(0.1);
          } else {
            const look = s.holder < 0 ? leaves.position : o;
            if (s.phase === 'go') a.face2(look.x, look.z, dt, 9);
            if (a.current === 'walk') a.play('ready', { fade: 0.15 });
          }
          const b = r.bend > 0 ? 1 : 0;
          a.modify = (p) => {
            p[P.sp] += b * 42 + (r.lunge > 0 ? 16 : 0);
            p[P.hip + 1] -= b * 0.2;
          };
          if (s.holder === i) hands.get(a)!.to('R', -0.2, 1.02, 0.28, 1, dt);
          else if (r.lunge > 0) hands.get(a)!.world('R', run[1 - i].pos.clone().setY(1.0), 1, dt, 25);
          else if (b) hands.get(a)!.world('R', leaves.position, 1, dt, 25);
          else hands.get(a)!.rest(dt);
        } else {
          a.modify = null;
          hands.get(a)!.rest(dt);
        }
        a.lookAt = null;
        a.update(dt);
      });
      if (s.holder >= 0) {
        run[s.holder].hand('R', leaves.position, 0.06, 0.02);
        leaves.rotation.set(0.5, run[s.holder].yaw, Math.sin(t * 9) * 0.2);
      } else {
        leaves.position.set(0, 0.24, 0);
        leaves.rotation.set(0, t * 0.3, 0.12);
      }
      spot.visible = s.phase === 'go' && s.holder < 0;
      const me = mine();
      you.visible = !ctx.demo && !over;
      you.position.set(me.pos.x, 0.014, me.pos.z);
      // your own safe line lights up once you carry the leaves
      safe.forEach((c, i) => {
        (c.material as THREE.MeshStandardMaterial).color.set(s.holder === i && !over ? '#ffd24a' : '#f6ead8');
      });
      line(false, dt);
      [...others(0), ...others(1)].forEach((q) => {
        q.lookAt = leaves.position;
        q.update(dt);
      });
      called = Math.max(0, called - dt);
      calls.forEach((b, n) => {
        b.visible = n === s.number && called > 0;
        b.scale.setScalar(0.8 + 0.25 * Math.sin(called * 9));
      });
      tags.forEach((g) => {
        const on = g.n === s.number;
        g.b.visible = s.phase === 'call' || !on;
        g.b.scale.setScalar(on ? 0.46 : 0.3);
        g.b.material.opacity = on ? 1 : 0.75;
      });
      chief.lookAt = leaves.position;
      chief.update(dt);
    },
    shot(portrait): Shot {
      const now = s2(),
        me = (now >= 0 ? run[now] : mine()).pos;
      if (big && now < 0)
        return portrait
          ? { at: v3(0, 0.4, 0), yaw: 0, pitch: 0.85, w: 8.5, h: 6, fov: 40, ease: 3 }
          : { at: v3(0, 0.4, 0.4), yaw: 0, pitch: 0.55, w: 14.4, h: 6.4, fov: 34 };
      return portrait
        ? { at: v3(me.x * 0.62, 0.55, me.z * 0.3), yaw: 0, pitch: 0.62, w: 5.3, h: 4.6, fov: 40, ease: 3.5 }
        : { at: v3(0, 0.55, -0.1), yaw: 0, pitch: 0.46, w: 13.8, h: 4.4, fov: 34 };
    },
    dispose() {
      acts.forEach((a) => a.dispose());
      [...tags.map((g) => g.b), ...calls].forEach(dropBadge);
    },
  } satisfies GameView;
};
