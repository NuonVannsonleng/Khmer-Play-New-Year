import * as THREE from 'three';
import type { Actor } from '@/scene/actor';
import { P } from '@/scene/pose';
import { groundRing } from '@/scene/props';
import { type GameView, type Shot, type ViewFactory, castList, damp, disposeTree, v3 } from '@/scene/view';
import { RULES as R, flight, gapAngle, ideal, pathAt } from './rules';
import { LortClassicSim } from './classic';
import { classicView } from './classic-scene';
import type { LortSim } from './sim';

export const createView: ViewFactory<LortSim | LortClassicSim> = async (ctx, sim) =>
  sim instanceof LortClassicSim ? classicView(ctx, sim) : arcadeView(ctx, sim);
const arcadeView: ViewFactory<LortSim> = async (ctx, sim) => {
  const root = ctx.root,
    ids = castList(ctx.cfg, 9),
    acts = new Map<string, Actor>();
  await Promise.all(
    ids.map(async (id, i) => {
      const a = await ctx.actor(id, i < 2);
      acts.set(id, a);
      root.add(a.group);
    }),
  );
  let runner!: Actor,
    ring: Actor[] = [],
    player = -1;
  const arms = Array<number>(8).fill(R.rest),
    dip = Array<number>(8).fill(0),
    goals = Array.from({ length: 8 }, () => ({
      L: { pos: v3(), weight: 1, fingers: v3(1, 0, 0.1) },
      R: { pos: v3(), weight: 1, fingers: v3(-1, 0, 0.1) },
    }));
  const mark = groundRing(0.22, 0.29, '#fff3dc', 0.95),
    fill = groundRing(0, 0.2, '#f3c862', 0.4),
    blob = groundRing(0, 0.17, '#3a1b10', 0.4);
  root.add(mark, fill, blob);
  const spotA = (i: number) => (i / 8) * Math.PI * 2,
    mid = (g: number, h: number, o: THREE.Vector3) => {
      const a = gapAngle(g),
        r = R.ring * Math.cos(Math.PI / 8);
      return o.set(Math.sin(a) * r, h, Math.cos(a) * r);
    };
  const setup = (p: number) => {
    player = p;
    const w = ctx.cfg.players[p].avatar;
    runner = acts.get(w)!;
    runner.modify = null;
    runner.goals.L = runner.goals.R = null;
    ring = ids.filter((i) => i !== w).map((i) => acts.get(i)!);
    ring.forEach((a, i) => {
      const g = spotA(i);
      a.teleport(Math.sin(g) * R.ring, Math.cos(g) * R.ring, g + Math.PI).play('link', { fade: 0 });
      a.mood = i % 2 ? 'grin' : 'smirk';
      a.goals.L = goals[i].L;
      a.goals.R = goals[i].R;
      a.modify = (q) => {
        const d = Math.max(dip[i], dip[(i + 7) % 8]);
        q[P.sp] += d * 9;
        q[P.lcl] -= d * 12;
        q[P.rcl] -= d * 12;
        q[P.hip + 1] -= d * 0.02;
      };
    });
    const s = sim.snapshot();
    runner.teleport(s.spot.x, s.spot.z, Math.atan2(s.spot.dx, s.spot.dz)).play('ready', { fade: 0 });
  };
  setup(sim.snapshot().player);
  const prev = { x: 0, z: 0, y: 0 },
    cur = { x: 0, z: 0, y: 0 },
    t = v3(),
    look = v3(),
    at = v3(0, 0.6, 0),
    next = { x: 0, z: 0, dx: 0, dz: 1 };
  let yaw = 0.9,
    trip = 9,
    over = false;
  const sync = () => {
    const s = sim.snapshot();
    cur.x = s.spot.x;
    cur.z = s.spot.z;
    cur.y = s.y;
  };
  sync();
  Object.assign(prev, cur);
  return {
    tick() {
      Object.assign(prev, cur);
      sync();
      if (Math.hypot(cur.x - prev.x, cur.z - prev.z) > 0.5) Object.assign(prev, cur);
    },
    events(ev) {
      for (const e of ev) {
        if (e.type === 'jump') {
          runner.play('jumpAir', { fade: 0.12 });
          runner.mood = 'focus';
          ctx.world.puff(runner.pos.x, runner.pos.z, 4, 0.8);
        } else if (e.type === 'land') {
          if (trip > 0.8) runner.play('land', { fade: 0.07, restart: true });
          ctx.world.puff(e.x!, e.z!, 5, 0.9);
        } else if (e.type === 'clear') {
          runner.mood = e.flag ? 'laugh' : 'grin';
          const c = sim.snapshot().course[sim.snapshot().index - 1];
          if (c) ring[c.gap].mood = ring[(c.gap + 1) % 8].mood = 'oh';
        } else if (e.type === 'touch') {
          trip = 0;
          runner.play('trip', { fade: 0.06, restart: true });
          runner.mood = 'oh';
          const c = sim.snapshot().course[sim.snapshot().index - 1];
          if (c) ring[c.gap].mood = ring[(c.gap + 1) % 8].mood = 'laugh';
        } else if (e.type === 'finish' || e.type === 'out') {
          over = true;
          runner.play(e.type === 'finish' ? 'cheer' : 'sheepish', { fade: 0.3 });
          runner.mood = e.type === 'finish' ? 'laugh' : 'sad';
          ring.forEach((a) => (a.mood = 'laugh'));
          if (e.type === 'finish') ctx.world.celebrate(runner.pos.x, 1.8, runner.pos.z);
        }
      }
    },
    update(dt, alpha) {
      const s = sim.snapshot();
      if (s.player !== player) {
        setup(s.player);
        over = false;
        sync();
        Object.assign(prev, cur);
      }
      trip += dt;
      const x = prev.x + (cur.x - prev.x) * alpha,
        z = prev.z + (cur.z - prev.z) * alpha,
        y = prev.y + (cur.y - prev.y) * alpha;
      runner.pos.set(x, y, z);
      runner.turnTo(Math.atan2(s.spot.dx, s.spot.dz), dt, 16);
      const c = s.course[s.index];
      if (!over && !s.airborne) {
        const a = runner.current;
        if (trip > 0.55 && !(a === 'land' && runner.time < 0.12)) runner.walk(0.14);
      }
      s.arms.forEach((h, g) => {
        arms[g] += (h - arms[g]) * damp(40, dt);
        const k = s.course.find((q) => q.gap === g && s.time > q.t - q.tell && s.time < q.t - q.tell + 0.18);
        dip[g] += ((k ? 1 : 0) - dip[g]) * damp(k ? 24 : 8, dt);
      });
      ring.forEach((a, i) => {
        for (const [g, k, sx] of [
          [goals[i].L, (i + 7) % 8, 1],
          [goals[i].R, i, -1],
        ] as const) {
          mid(k, arms[k], t);
          a.toLocal(t, g.pos);
          g.pos.x -= sx * 0.075;
        }
        a.lookAt = look;
        a.update(dt);
      });
      if (c && !over) {
        pathAt(s.course, c.t - ideal, next);
        mark.visible = fill.visible = true;
        mark.position.set(next.x, 0.014, next.z);
        fill.position.set(next.x, 0.013, next.z);
        const u = Math.max(0, c.t - ideal - s.time);
        mark.scale.setScalar(1 + Math.min(1.4, u * 1.5));
        fill.visible = u < 0.14;
      } else mark.visible = fill.visible = false;
      if (c) runner.lookAt = mid(c.gap, 0.4, v3());
      blob.position.set(x, 0.012, z);
      blob.visible = y > 0.02;
      runner.update(dt);
      runner.joint('head', look);
      void flight;
      const g = c ?? s.course[s.course.length - 1],
        a = gapAngle(g.gap),
        dir = a + (g.inward ? Math.PI : 0);
      let want = dir + Math.PI / 2,
        alt = dir - Math.PI / 2;
      const near = (q: number) => Math.abs(Math.atan2(Math.sin(q - yaw), Math.cos(q - yaw)));
      if (near(alt) < near(want)) [want, alt] = [alt, want];
      void alt;
      yaw += Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * damp(1.5, dt);
      at.lerp(t.set(x * (ctx.narrow() ? 0.78 : 0.6), 0.62, z * (ctx.narrow() ? 0.78 : 0.6)), damp(3.2, dt));
    },
    shot(portrait): Shot {
      if (over)
        return { at: v3(runner.pos.x * 0.75, 0.95, runner.pos.z * 0.75), yaw, pitch: 0.24, w: 4.2, h: 3.1, fov: 34, ease: 4 };
      return { at: at.clone(), yaw, pitch: portrait ? 0.44 : 0.33, w: portrait ? 3.9 : 4.8, h: 3.0, fov: 36, ease: 9 };
    },
    dispose() {
      acts.forEach((a) => a.dispose());
      [mark, fill, blob].forEach(disposeTree);
    },
  } satisfies GameView;
};
