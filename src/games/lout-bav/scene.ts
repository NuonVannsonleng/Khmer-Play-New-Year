import * as THREE from 'three';
import type { Actor } from '@/scene/actor';
import { bamboo, bystanders, mesh, Reach, sack } from '@/scene/festkit';
import { P } from '@/scene/pose';
import { groundRing, redWeave } from '@/scene/props';
import { castList, chalk, damp, type GameView, type Shot, v3, type ViewFactory } from '@/scene/view';
import { LOUT, type LoutSim } from './classic';

const START = 7.2;
export const createView: ViewFactory<LoutSim> = async (ctx, sim) => {
  const root = ctx.root,
    N = sim.racers,
    gap = N > 8 ? 0.95 : 1.24,
    /** half the width of the track */ W = (N * gap) / 2,
    // people next to each other first: 0 and 1 in the middle, the others outwards
    LANE = (i: number) => ((i % 2 ? 1 : -1) * (0.5 + Math.floor(i / 2)) + (N % 2 ? 0.5 : 0)) * gap,
    acts = await Promise.all(castList(ctx.cfg, N > 8 ? N : N + 4).map((id, i) => ctx.actor(id, i < 2 && N < 12)));
  acts.forEach((a) => root.add(a.group));
  const run = acts.slice(0, N),
    friends = acts.slice(N),
    end = START - LOUT.length,
    one = sack(),
    map = (one.material as THREE.MeshStandardMaterial).map!;
  bystanders(
    friends,
    [
      [-W - 1, 1.2],
      [W + 1, -0.8],
      [-W - 0.8, -4.2],
      [W + 0.9, -4.6],
    ],
    v3(0, 0.9, 0),
  );
  const R = run.map((a: Actor, i) => {
    const s = mesh(one.geometry, one.material as THREE.Material);
    root.add(s);
    a.teleport(LANE(i), START, Math.PI).play('jumpCrouch', { fade: 0 });
    return { s, reach: new Reach(a), lean: 0, z: START, land: 0, fall: 0 };
  });
  const lines = new THREE.Group();
  for (let i = 0; i <= N; i++) lines.add(chalk(i * gap - W, START + 0.4, i * gap - W, end - 0.4, 0.035, '#f6ead8', 0.42));
  lines.add(chalk(-W, START - 0.3, W, START - 0.3, 0.07), chalk(-W, end, W, end, 0.1, '#f6ead8', 0.95));
  const flag = mesh(
    new THREE.PlaneGeometry(W * 2 - 0.06, 0.34),
    new THREE.MeshStandardMaterial({ map: redWeave(), side: THREE.DoubleSide, roughness: 0.95 }),
    0,
    2.2,
    end - 0.1,
  );
  lines.add(
    bamboo(v3(-W - 0.1, 0, end - 0.1), v3(-W - 0.1, 2.5, end - 0.1)),
    bamboo(v3(W + 0.1, 0, end - 0.1), v3(W + 0.1, 2.5, end - 0.1)),
    flag,
  );
  root.add(lines);
  const you = groundRing(0.34, 0.41, '#ffd24a', 0.95),
    tilt = new THREE.Group(),
    needle = new THREE.Mesh(
      new THREE.CircleGeometry(0.055, 20),
      new THREE.MeshBasicMaterial({ color: '#2c6b46', depthTest: false, toneMapped: false }),
    );
  // a balance bar over your head, so the lean is easy to read
  const bar = (w: number, h: number, c: string, o: number) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false, toneMapped: false }),
    );
    m.renderOrder = 9;
    tilt.add(m);
    return m;
  };
  bar(0.86, 0.1, '#1a1817', 0.55);
  bar(0.4, 0.06, '#f6ead8', 0.9);
  for (const s of [-1, 1]) bar(0.16, 0.06, '#c83e37', 0.9).position.x = s * 0.32;
  needle.renderOrder = 10;
  needle.position.z = 0.01;
  tilt.add(needle);
  root.add(you, tilt);
  return {
    events(ev) {
      for (const e of ev) {
        const a = e.p !== undefined && e.p >= 0 ? run[e.p] : null;
        if (e.type === 'jump') a!.play('jumpAir', { fade: 0.07, restart: true });
        else if (e.type === 'land') {
          a!.play('land', { fade: 0.05, restart: true });
          R[e.p!].land = 1;
          ctx.world.puff(a!.pos.x, a!.pos.z, 2, 0.6);
        } else if (e.type === 'fall') {
          a!.play('fallBack', { fade: 0.14 });
          a!.mood = 'oh';
          ctx.world.puff(a!.pos.x, a!.pos.z, 9, 1.2);
        } else if (e.type === 'finish') {
          a!.play('fistPump', { fade: 0.15, then: 'cheer' });
          a!.mood = 'laugh';
          if (e.v === 1) ctx.world.celebrate(a!.pos.x, 1.9, a!.pos.z);
        } else if (e.type === 'brace') {
          run.forEach((q, i) => {
            q.play('jumpCrouch', { fade: 0.2 });
            q.mood = 'focus';
            R[i].z = START;
            R[i].fall = 0;
            q.teleport(LANE(i), START, Math.PI);
          });
        }
      }
    },
    update(dt) {
      const s = sim.snapshot();
      s.r.forEach((r, i) => {
        const a = run[i],
          q = R[i],
          done = r.place > 0 && s.phase !== 'ready',
          u = r.air >= 0 ? r.air / LOUT.air : 0;
        q.z += (START - r.x - q.z) * damp(26, dt);
        q.lean += (r.lean - q.lean) * damp(14, dt);
        q.land *= Math.exp(-9 * dt);
        q.fall += ((r.fell ? 1 : 0) - q.fall) * damp(7, dt);
        const y = 4 * 0.3 * u * (1 - u);
        a.pos.set(LANE(i) + q.lean * 0.12, y * (1 - q.fall), q.z);
        a.turnTo(Math.PI, dt);
        const up = a.current === 'jumpAir' || a.current === 'land' || a.current === 'jumpCrouch',
          k = 1 - q.fall;
        a.modify = (p) => {
          // both feet share the sack
          for (const [o, sd] of [
            [P.lf, 1],
            [P.rf, -1],
          ] as const) {
            p[o] = p[o] * (1 - k) + sd * 0.075 * k;
            p[o + 1] *= 1 - 0.7 * k;
            p[o + 2] = p[o + 2] * (1 - k) + 0.02 * k;
            p[o + 3] *= 1 - k;
          }
          // the knees can only bend as far as the cloth lets them
          p[P.lk] *= 1 - k;
          p[P.rk] *= 1 - k;
          p[P.hip + 1] *= 1 - 0.78 * k;
          p[P.hip + 2] *= 1 - k;
          p[P.sp + 2] += q.lean * 16 * k;
          p[P.hipR + 2] += q.lean * 9 * k;
          p[P.hip] -= q.lean * 0.07 * k;
        };
        if (up && !r.fell && !done) {
          q.reach.to('L', 0.19, 0.86, 0.1, 1, dt, 20);
          q.reach.to('R', -0.19, 0.86, 0.1, 1, dt, 20);
        } else q.reach.rest(dt);
        a.lookAt = null;
        a.update(dt);
        a.group.rotation.z = q.lean * 0.3 * k;
        const S = q.s;
        S.position.set(a.pos.x, a.pos.y, a.pos.z - 0.085 * (1 - q.fall));
        S.rotation.set(-q.fall * 1.1, Math.PI, 0);
        S.rotation.z = q.lean * 0.3 * k;
        // squash on landing, and fall round the ankles once across the line
        const sq = done ? 0.34 : 1 - q.land * 0.13 - q.fall * 0.3;
        S.scale.set(1 + (1 - sq) * 0.45, S.scale.y + (sq - S.scale.y) * damp(12, dt), 1 + (1 - sq) * 0.45);
      });
      friends.forEach((f) => f.update(dt));
      const i = sim.eyes,
        r = s.r[i],
        a = run[i],
        mine = !ctx.demo && !r.fell && !r.place;
      you.visible = mine;
      you.position.set(a.pos.x, 0.014, a.pos.z);
      tilt.visible = mine && s.phase === 'run';
      tilt.position.set(a.pos.x, 1.98, a.pos.z);
      tilt.rotation.x = -0.32;
      needle.position.x = Math.max(-1, Math.min(1, r.lean)) * 0.38;
      (needle.material as THREE.MeshBasicMaterial).color.set(Math.abs(r.lean) > 0.5 ? '#ffffff' : '#2c6b46');
      flag.rotation.x = Math.sin(performance.now() / 700) * 0.12;
    },
    shot(portrait): Shot {
      const i = ctx.demo ? 0 : sim.eyes,
        z = run[i].pos.z;
      return portrait
        ? { at: v3(run[i].pos.x * 0.6, 0.85, z - 1.1), yaw: 0, pitch: 0.36, w: 3.3, h: 3.3, fov: 42, ease: 4 }
        : N > 6
          ? { at: v3(run[i].pos.x * 0.7, 0.75, z - 1.4), yaw: 0, pitch: 0.36, w: 9.5, h: 4.2, fov: 40, ease: 4 }
          : { at: v3(0, 0.75, z - 1.2), yaw: 0, pitch: 0.34, w: Math.max(7, W * 2 + 2), h: 3.7, fov: 40, ease: 4 };
    },
    dispose() {
      acts.forEach((a) => a.dispose());
      map.dispose();
    },
  } satisfies GameView;
};
