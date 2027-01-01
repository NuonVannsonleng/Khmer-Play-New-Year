import type { Actor } from '@/scene/actor';
import { Reach } from '@/scene/festkit';
import { groundRing } from '@/scene/props';
import { castList, damp, type GameView, type Shot, v3, type ViewFactory } from '@/scene/view';
import { PONG, type PongSim } from './classic';

const TAU = Math.PI * 2,
  LAP = TAU * PONG.lane;
const ring = (a: number, r: number): [number, number] => [Math.sin(a) * r, Math.cos(a) * r];
export const createView: ViewFactory<PongSim> = async (ctx, sim) => {
  const root = ctx.root,
    acts = await Promise.all(castList(ctx.cfg, 8).map((id, i) => ctx.actor(id, i < 2)));
  acts.forEach((a) => root.add(a.group));
  const reach = new Map<Actor, Reach>(acts.map((a) => [a, new Reach(a)])),
    lead = acts.slice(0, 2),
    mates = acts.slice(2, 4),
    still = [acts.slice(4, 6), acts.slice(6, 8)];
  still.forEach((c, k) =>
    c.forEach((a, n) => {
      const [x, z] = ring(((k + 1) * TAU) / 3 + (n ? 0.13 : -0.13), PONG.ring);
      a.teleport(x, z, Math.atan2(-x, -z)).play(n ? 'idle' : 'wave', { fade: 0 });
      a.idle(0).mood = 'grin';
    }),
  );
  const gap = groundRing(0.5, 0.6, '#ffd24a', 0.9),
    you = groundRing(0.3, 0.37, '#ffd24a', 0.95),
    meet = groundRing(0.4, 0.48, '#fff3dc', 0.6);
  root.add(gap, you, meet, groundRing(PONG.ring - 0.03, PONG.ring + 0.03, '#f6ead8', 0.4, 110));
  gap.position.z = PONG.ring;
  meet.position.z = -PONG.lane;
  const at = [v3(), v3()],
    mix = [0, 0];
  /** who each leader holds hands with after this many swaps */
  const mate = (i: number) => mates[(i + sim.snapshot().swaps) % 2];
  const hold = (l: Actor, r: Actor, dt: number, on: boolean) => {
    // joined hands hang between two people side by side
    const A = reach.get(l)!,
      B = reach.get(r)!,
      mid = l.pos.clone().lerp(r.pos, 0.5).setY(0.82),
      close = on && l.pos.distanceTo(r.pos) < 1.15,
      a = l.toLocal(r.pos, v3()).x > 0 ? 'L' : 'R',
      b = r.toLocal(l.pos, v3()).x > 0 ? 'L' : 'R';
    if (close) {
      A.world(a, mid, 1, dt);
      B.world(b, mid, 1, dt);
      for (const [q, s] of [
        [A, a],
        [B, b],
      ] as const)
        q[s === 'L' ? 'R' : 'L'].weight *= Math.exp(-9 * dt);
    } else {
      A.rest(dt);
      B.rest(dt);
    }
  };
  let first = true;
  const go = (a: Actor, x: number, z: number, yaw: number | null, dt: number, rate = 20) => {
    const d = Math.hypot(x - a.pos.x, z - a.pos.z);
    if (first) a.teleport(x, z, yaw ?? 0);
    a.pos.x += (x - a.pos.x) * damp(rate, dt);
    a.pos.z += (z - a.pos.z) * damp(rate, dt);
    if (yaw !== null) a.turnTo(yaw, dt, 12);
    return d;
  };
  return {
    events(ev) {
      for (const e of ev) {
        if (e.type === 'touch') {
          lead[e.p!].mood = 'laugh';
          lead[1 - e.p!].mood = 'oh';
          ctx.world.puff(0, PONG.ring, 6, 1);
        } else if (e.type === 'swap') {
          [...lead, ...mates].forEach((a) => (a.mood = 'laugh'));
          ctx.world.puff(0, -PONG.lane, 8, 1);
        } else if (e.type === 'slip' || e.type === 'stumble') lead[e.p!].mood = 'oh';
        else if (e.type === 'win') {
          for (const i of [0, 1]) {
            const w = i === e.p;
            for (const a of [lead[i], mate(i)]) {
              a.play(w ? 'cheer' : 'groan', { fade: 0.2, then: w ? undefined : 'laugh' });
              a.mood = 'laugh';
            }
          }
          ctx.world.celebrate(0, 1.9, PONG.ring);
          still.flat().forEach((a) => a.play('clapLoop', { fade: 0.25 }));
        } else if (e.type === 'music' && e.flag) still.flat().forEach((a) => a.idle(0.3));
      }
    },
    update(dt) {
      const s = sim.snapshot(),
        over = s.phase === 'over';
      for (const i of [0, 1] as const) {
        const q = s.side[i],
          L = lead[i],
          M = mate(i),
          dir = i === s.tap ? 1 : -1;
        if (s.phase === 'walk' && i !== s.tap) {
          // the couple in the ring, holding hands, waiting
          const [x, z] = ring(-0.14, PONG.ring),
            [u, w] = ring(0.14, PONG.ring);
          for (const [a, X, Z] of [
            [L, x, z],
            [M, u, w],
          ] as const) {
            const d = go(a, X, Z, Math.PI, dt, 6);
            if (d > 0.25) a.walk();
            else if (a.current === 'walk' || a.current === 'cheer' || a.current === 'laugh') a.idle(0.25);
            a.lookAt = lead[s.tap].pos.clone().setY(1.3);
          }
          at[i].copy(L.pos);
          mix[i] = 0;
        } else if (!over) {
          const a = s.phase === 'walk' ? s.a : (dir * q.run * TAU) / LAP;
          const swapping = q.swap >= 0;
          mix[i] += ((swapping ? 1 : 0) - mix[i]) * damp(9, dt);
          // at the meeting point the couples spin round each other
          const turn = mix[i] * 0.45,
            [x, z] = ring(a, PONG.lane - turn),
            [u, w] = ring(a - dir * (0.24 + mix[i] * 0.1), PONG.lane + 0.06 + turn * 0.6),
            yaw = a + (dir * Math.PI) / 2;
          const rate = s.phase === 'walk' ? 7 : 16;
          for (const [n, X, Z] of [
            [L, x, z],
            [M, u, w],
          ] as const) {
            go(n, X, Z, yaw + mix[i] * 2.4 * dir, dt, rate);
            n.walk(0.15);
            n.lookAt = null;
          }
          at[i].copy(L.pos);
        } else {
          const w = s.result === i,
            [x, z] = w ? ring(-0.14, PONG.ring) : ring(dir * 0.42, PONG.lane + 0.35),
            [u, k] = w ? ring(0.14, PONG.ring) : ring(dir * 0.64, PONG.lane + 0.35);
          go(L, x, z, w ? 0 : Math.atan2(-x, -z), dt, 7);
          go(M, u, k, w ? 0 : Math.atan2(-u, -k), dt, 7);
        }
        hold(L, M, dt, !over && q.swap < 0);
        L.update(dt);
        M.update(dt);
      }
      first = false;
      still.forEach((c) => {
        hold(c[0], c[1], dt, !over);
        c.forEach((a) => {
          a.lookAt = at[s.tap].clone().setY(1.2);
          a.update(dt);
        });
      });
      const me = lead[sim.eyes];
      you.visible = !ctx.demo && !over;
      you.position.set(me.pos.x, 0.014, me.pos.z);
      gap.visible = s.phase === 'run';
      meet.visible = s.phase === 'run' && s.side[0].swap === -1;
    },
    shot(portrait): Shot {
      return portrait
        ? { at: v3(0, 0.3, 0.2), yaw: 0, pitch: 0.72, w: 7.1, h: 5.6, fov: 38 }
        : { at: v3(0, 0.35, 0.1), yaw: 0, pitch: 0.52, w: 10, h: 4.7, fov: 34 };
    },
    dispose() {
      acts.forEach((a) => a.dispose());
    },
  } satisfies GameView;
};
