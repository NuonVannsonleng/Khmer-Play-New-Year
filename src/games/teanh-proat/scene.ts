import * as THREE from 'three';
import type { Actor } from '@/scene/actor';
import { CLIPS } from '@/scene/clips';
import { P, lerpPose } from '@/scene/pose';
import { Rope, groundRing, redWeave } from '@/scene/props';
import { type GameView, type Shot, type ViewFactory, castList, chalk, damp, disposeTree, sides, v3 } from '@/scene/view';
import type { TeanhClassicSim } from './classic';
import { RULES as R } from './rules';
import type { TeanhSim } from './sim';

const HARD = CLIPS.pullHard.keys[0].pose,
  SLIP = CLIPS.slip.keys[0].pose;
interface Puller {
  a: Actor;
  side: 1 | -1;
  i: number;
  base: number;
  feet: [number, number];
  lift: [number, number];
  tgt: [number, number];
  w: number;
  slip: number;
  L: { pos: THREE.Vector3; weight: number };
  R: { pos: THREE.Vector3; weight: number };
}
export const createView: ViewFactory<TeanhSim | TeanhClassicSim> = async (ctx, sim) => {
  const root = ctx.root,
    big = ctx.cfg.players.length > 2,
    p0 = ctx.cfg.players[0].avatar,
    p1 = ctx.cfg.players[1]?.avatar,
    ids = castList(ctx.cfg, 9),
    rest = ids.filter((i) => i !== p0 && i !== p1),
    two = big ? sides(ctx.cfg, 4) : null,
    // people on each side of the ribbon
    N = two ? Math.max(two[0].length, two[1].length) : 4,
    gapX = N > 5 ? 0.74 : 0.92,
    LEN = Math.max(5, 1.4 + N * gapX + 0.4),
    order = two ? [...two[0], ...two[1]] : [p0, rest[0], rest[2], rest[4], p1 ?? rest[6], rest[1], rest[3], rest[5]],
    first = two ? two[0].length : 4,
    acts = await Promise.all(order.map((id, i) => ctx.actor(id, N < 6 && (i < first ? i : i - first) < 2)));
  const caller = await ctx.actor(big ? 'veha' : (rest[6] ?? 'veha'), false);
  acts.forEach((a) => root.add(a.group));
  root.add(caller.group);
  caller.teleport(0.1, -2.1, 0).play('clapLoop', { fade: 0 });
  const team: Puller[] = acts.map((a, k) => {
    const side = (k < first ? -1 : 1) as 1 | -1,
      i = k < first ? k : k - first,
      base = side * (0.95 + i * gapX);
    a.teleport(base, 0.12, side < 0 ? Math.PI / 2 : -Math.PI / 2).play('brace', { fade: 0 });
    return {
      a,
      side,
      i,
      base,
      feet: [base, base],
      lift: [1, 1],
      tgt: [base, base],
      w: 0,
      slip: 0,
      L: { pos: v3(), weight: 1 },
      R: { pos: v3(), weight: 1 },
    };
  });
  const rope = new Rope(120, 0.024);
  root.add(rope.mesh);
  const rib = new THREE.Group(),
    cloth = new THREE.MeshStandardMaterial({ color: '#c5302c', roughness: 0.9, side: THREE.DoubleSide }),
    kn = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.022, 10, 18).rotateY(Math.PI / 2), cloth);
  kn.castShadow = true;
  rib.add(kn);
  const tails = [-1, 1].map((s) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.34, 2, 8).translate(0, -0.17, 0), cloth);
    m.castShadow = true;
    m.rotation.y = s * 0.4;
    rib.add(m);
    return m;
  });
  root.add(rib);
  root.add(
    chalk(-R.line, -0.9, -R.line, 1.2, 0.07, '#f6ead8', 0.85),
    chalk(R.line, -0.9, R.line, 1.2, 0.07, '#f6ead8', 0.85),
    chalk(0, -0.35, 0, 0.6, 0.04),
  );
  const post = (x: number) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.2, 0.012),
      new THREE.MeshStandardMaterial({ map: redWeave(), roughness: 0.95 }),
    );
    m.position.set(x, 0.75, -0.9);
    const s = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.018, 0.86, 8),
      new THREE.MeshStandardMaterial({ color: '#a9854a', roughness: 0.9 }),
    );
    s.position.set(x - 0.13, 0.43, -0.9);
    m.castShadow = s.castShadow = true;
    root.add(m, s);
    return [m, s];
  };
  const posts = [...post(-R.line), ...post(R.line)];
  const pulse = groundRing(0.5, 0.56, '#fff3dc', 0.85),
    goal = groundRing(0.15, 0.19, '#c83e37', 0.95);
  root.add(pulse, goal);
  let m = 0,
    v = 0,
    pw = [0, 0],
    over = false,
    t = 0,
    fall = 0;
  const at = (x: number, out: THREE.Vector3) => {
    const e = Math.abs(x + m) / (LEN - 0.4);
    out.set(
      x,
      (1 - fall * 0.97) * 0.9 +
        0.045 * e * e +
        Math.sin(x * 9 + t * 22) * 0.004 * (pw[0] + pw[1]) * (1 - fall) -
        (e > 1 ? (e - 1) * 1.7 * (1 - fall) : 0),
      0.12 + fall * 0.34 + Math.sin(x * 1.3) * 0.006,
    );
    return out;
  };
  const you = groundRing(0.34, 0.41, '#ffd24a', 0.95),
    seat = ctx.cfg.players.map((p, i) => ctx.cfg.players.slice(0, i).filter((q) => q.team === p.team).length),
    /** whoever stands for this person on the rope */
    mine = (p: number) => team[(ctx.cfg.players[p].team ?? p) * first + seat[p]];
  you.visible = false;
  root.add(you);
  const tmp = v3(),
    look = v3(0, 1, 0);
  return {
    events(ev) {
      for (const e of ev) {
        if (e.type === 'pull') pw[e.p!] = Math.max(pw[e.p!], 0.55 + e.v! * 0.45);
        else if (e.type === 'slip') (big ? mine(e.i ?? 0) : team[(e.p ?? 0) * 4]).slip = 1;
        else if (e.type === 'surge' || e.type === 'botSurge') {
          const s = e.type === 'surge' ? -1 : 1;
          team
            .filter((k) => k.side === s)
            .forEach((k) => {
              k.a.mood = 'oh';
              ctx.world.puff(k.a.pos.x, 0.2, 5, 1.1);
            });
        } else if (e.type === 'win' || e.type === 'lose' || e.type === 'draw') {
          over = true;
          const w = e.type === 'draw' ? 0 : e.type === 'win' ? -1 : 1;
          team.forEach((k) => {
            k.a.modify = null;
            k.a.goals.L = k.a.goals.R = null;
            if (w === 0) {
              k.a.play('laugh', { fade: 0.3 });
              k.a.mood = 'laugh';
            } else if (k.side === w) {
              k.a.play(k.i === 1 ? 'fallBack' : 'cheer', { fade: 0.2, then: k.i === 1 ? undefined : 'cheer' });
              k.a.mood = 'laugh';
            } else {
              k.a.play('stumble', { fade: 0.15, then: 'laugh' });
              k.a.mood = 'oh';
            }
          });
          caller.play('cheer', { fade: 0.2 });
          caller.mood = 'laugh';
          if (w) ctx.world.celebrate(w * 2, 1.7, 0);
        } else if (e.type === 'chant') {
          // the caller asks, everyone answers
          caller.play('cheer', { fade: 0.12, restart: true });
          caller.mood = 'laugh';
          team.forEach((k) => (k.a.mood = e.i === 3 ? 'focus' : 'laugh'));
        } else if (e.type === 'call' || e.type === 'brace') {
          over = false;
          team.forEach((k) => {
            k.a.play('brace', { fade: 0.3 });
            k.a.mood = 'focus';
          });
          caller.play('clapLoop', { fade: 0.2 });
        }
      }
    },
    update(dt) {
      const s = sim.snapshot();
      t += dt;
      fall = over ? Math.min(1, fall + dt * (1.2 + fall * 5)) : 0;
      const pm = m;
      m += (s.marker - m) * damp(20, dt);
      if (Math.abs(s.marker - m) > 1) m = s.marker;
      v += ((dt ? (m - pm) / dt : 0) - v) * damp(8, dt);
      pw = pw.map((x) => x * Math.exp(-5.5 * dt));
      ctx.world.wind.set(-v * 1.1 + 0.25, 0.15);
      rope.set((u, o) => at((u * 2 - 1) * LEN - m, o));
      at(-m, rib.position);
      tails.forEach((c, i) => {
        c.rotation.z = Math.max(-1, Math.min(1, v * 1.6)) + Math.sin(t * 5 + i) * 0.09;
      });
      goal.position.set(-m, 0.014, 0.12);
      team.forEach((k, n) => {
        const A = k.a,
          fwd = -k.side;
        A.pos.x = k.base - m;
        if (!over) {
          const own = pw[k.side < 0 ? 0 : 1],
            delay = Math.max(0, own - k.i * 0.06),
            losing = Math.max(0, k.side < 0 ? -v : v);
          k.w += (Math.min(1, 0.18 + delay * 1.05 - losing * 0.3) - k.w) * damp(13 - k.i * 1.6, dt);
          k.slip = Math.max(k.slip * Math.exp(-4 * dt), Math.min(1, losing * 0.9 - 0.15));
          if (A.current !== 'brace') A.play('brace', { fade: 0.3 });
          const w = k.w,
            sl = Math.max(0, k.slip) * 0.65;
          // feet stay planted in the world and re-step once the body has travelled
          for (const f of [0, 1] as const) {
            if (k.lift[f] >= 1 && Math.abs(A.pos.x - k.feet[f]) > 0.2 && k.lift[1 - f] >= 1) {
              k.lift[f] = 0;
              k.tgt[f] = A.pos.x + Math.sign(A.pos.x - k.feet[f]) * 0.1;
              if (losing > 0.25) ctx.world.puff(A.pos.x + fwd * 0.2, 0.15, 2, 0.5);
            }
            if (k.lift[f] < 1) {
              const q = k.feet[f];
              k.lift[f] = Math.min(1, k.lift[f] + dt * 5.5);
              k.feet[f] = q + (k.tgt[f] - q) * damp(18, dt);
            }
          }
          A.modify = (p) => {
            lerpPose(p, HARD, w * 0.85, p);
            if (sl > 0.02) lerpPose(p, SLIP, sl, p);
            for (const f of [0, 1]) {
              const o = f ? P.rf : P.lf;
              p[o + 2] += (k.feet[f] - A.pos.x) * fwd;
              p[o + 1] += Math.sin(Math.PI * k.lift[f]) * 0.07;
            }
            p[P.hip] += Math.sin(t * 2 + n) * 0.006;
          };
          for (const [g, dz, dy] of [
            [k.L, 0.36 - w * 0.14, 0.012],
            [k.R, 0.06 - w * 0.14, 0.012],
          ] as const) {
            at(A.pos.x + fwd * dz, tmp);
            A.toLocal(tmp, g.pos);
            g.pos.x += g === k.L ? 0.045 : -0.045;
            g.pos.y += dy;
            g.weight = 1;
          }
          A.goals.L = k.L;
          A.goals.R = k.R;
          A.mood = s.phase === 'brace' ? 'focus' : k.slip > 0.5 ? 'oh' : w > 0.5 ? 'sad' : 'focus';
        } else if (A.current === 'laugh') A.mood = 'laugh';
        A.lookAt = over ? null : look.set(-m, 1.05, 0.12);
        A.update(dt);
      });
      caller.lookAt = rib.position;
      caller.update(dt);
      const me = ctx.cfg.online && !ctx.demo ? mine(sim.viewer) : null;
      you.visible = !!me && big;
      if (me) you.position.set(me.a.pos.x, 0.014, 0.12);
      const on = s.phase === 'pull';
      pulse.visible = goal.visible = on;
      if (on) {
        const ph = s.pulse,
          f = ph - Math.floor(ph);
        pulse.position.copy(goal.position);
        pulse.scale.setScalar(0.42 + (1 - f) * 1.3);
        (pulse.material as THREE.MeshBasicMaterial).opacity = 0.25 + f * 0.7;
      }
    },
    shot(portrait): Shot {
      const wide = (0.95 + N * gapX) * 2;
      if (N > 4)
        return portrait
          ? { at: v3(0, 0.6, 0), yaw: -1.05, pitch: 0.34, w: 3.6 + N * 0.3, h: 4.4, fov: 40 }
          : { at: v3(0, 0.88, 0), yaw: 0.05, pitch: 0.16, w: wide + 0.8, h: 2.8, fov: 32 };
      return portrait
        ? { at: v3(0, 0.85, 0), yaw: -0.5, pitch: 0.3, w: 5.4, h: 3.2, fov: 38 }
        : { at: v3(0, 0.88, 0), yaw: 0.05, pitch: 0.14, w: 9.4, h: 2.6, fov: 32 };
    },
    dispose() {
      [...acts, caller].forEach((a) => a.dispose());
      rope.dispose();
      [rib, pulse, goal].forEach(disposeTree);
      posts.forEach((m) => {
        m.removeFromParent();
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
    },
  } satisfies GameView;
};
