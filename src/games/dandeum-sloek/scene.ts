import * as THREE from 'three';
import { badge, branch, dropBadge, Reach } from '@/scene/festkit';
import { P } from '@/scene/pose';
import { groundRing } from '@/scene/props';
import { castList, chalk, damp, type GameView, type Shot, v3, type ViewFactory } from '@/scene/view';
import { SLOEK, SloekSim } from './classic';

export const createView: ViewFactory<SloekSim> = async (ctx, sim) => {
  const root = ctx.root,
    acts = await Promise.all(castList(ctx.cfg, 9).map((id, i) => ctx.actor(id, i < 2)));
  acts.forEach((a) => root.add(a.group));
  const run = acts.slice(0, 2),
    team = [
      [acts[2], acts[3], acts[4]],
      [acts[5], acts[6], acts[7]],
    ],
    chief = acts[8];
  chief.teleport(0, -3.5, 0).play('idle', { fade: 0 });
  const H = SLOEK.home,
    reach = run.map((a) => new Reach(a)),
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
    [0, 1, 2, 3].map((n) => {
      const b = badge(String(n + 1), t ? '#c83e37' : '#1f3a5f');
      b.position.set((t ? 1 : -1) * (H + 0.35), 1.95, SloekSim.lineZ(n));
      b.scale.setScalar(0.34);
      root.add(b);
      return { b, t, n };
    }),
  );
  const big = [0, 1, 2, 3].map((n) => {
    const b = badge(String(n + 1), '#b98a35');
    b.position.set(0, 2.25, -3.5);
    b.visible = false;
    root.add(b);
    return b;
  });
  let called = 0;
  /** the three who stay in line fill the places around the runner */
  const line = (snap: boolean, dt: number) => {
    const num = sim.snapshot().number;
    team.forEach((list, t) => {
      const s = t ? 1 : -1,
        free = [0, 1, 2, 3].filter((n) => n !== num);
      list.forEach((a, k) => {
        const x = s * (H + 0.35),
          z = SloekSim.lineZ(free[k]);
        if (snap) a.teleport(x, z, (-s * Math.PI) / 2).play(k % 2 ? 'ready' : 'clapLoop', { fade: 0 });
        else {
          const d = Math.abs(z - a.pos.z);
          a.pos.z += (z - a.pos.z) * damp(5, dt);
          a.pos.x = x;
          void d;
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
          run.forEach((q, i) => {
            q.play('ready', { fade: 0.2 });
            q.mood = 'focus';
            q.teleport(s.r[i].x + (i ? 0.35 : -0.35), s.r[i].z, i ? -Math.PI / 2 : Math.PI / 2);
          });
          team.flat().forEach((q, i) => q.play(i % 2 ? 'ready' : 'clapLoop', { fade: 0.3 }));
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
          team[w].forEach((q) => q.play('cheer', { fade: 0.25 }));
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
          if (s.holder === i) reach[i].to('R', -0.2, 1.02, 0.28, 1, dt);
          else if (r.lunge > 0) reach[i].world('R', run[1 - i].pos.clone().setY(1.0), 1, dt, 25);
          else if (b) reach[i].world('R', leaves.position, 1, dt, 25);
          else reach[i].rest(dt);
        } else {
          a.modify = null;
          reach[i].rest(dt);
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
      const me = run[sim.eyes];
      you.visible = !ctx.demo && !over;
      you.position.set(me.pos.x, 0.014, me.pos.z);
      // your own safe line lights up once you carry the leaves
      safe.forEach((c, i) => {
        (c.material as THREE.MeshStandardMaterial).color.set(s.holder === i && !over ? '#ffd24a' : '#f6ead8');
      });
      line(false, dt);
      team.flat().forEach((q) => {
        q.lookAt = leaves.position;
        q.update(dt);
      });
      called = Math.max(0, called - dt);
      big.forEach((b, n) => {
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
      const me = run[sim.eyes].pos;
      return portrait
        ? { at: v3(me.x * 0.62, 0.55, me.z * 0.3), yaw: 0, pitch: 0.62, w: 5.3, h: 4.6, fov: 40, ease: 3.5 }
        : { at: v3(0, 0.55, -0.1), yaw: 0, pitch: 0.46, w: 13.8, h: 4.4, fov: 34 };
    },
    dispose() {
      acts.forEach((a) => a.dispose());
      [...tags.map((g) => g.b), ...big].forEach(dropBadge);
    },
  } satisfies GameView;
};
