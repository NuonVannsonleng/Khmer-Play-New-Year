import * as THREE from 'three';
import type { Actor } from '@/scene/actor';
import { CLAPS } from '@/scene/clips';
import { P, lerpPose, makePose, type Pose } from '@/scene/pose';
import { type GameView, type Shot, type ViewFactory, castList, chalk, damp, v3 } from '@/scene/view';
import { RULES as R } from './rules';
import type { KouhSim, Track } from './sim';

/** Half a coconut shell, dome up (to stand on) or cupped in a palm. */
function shellGeo(r: number) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * 1.5;
    pts.push(new THREE.Vector2(Math.sin(a) * r * 1.02 + 1e-4, Math.cos(a) * r * 0.94));
  }
  for (let i = 12; i >= 0; i--) {
    const a = (i / 12) * 1.46;
    pts.push(new THREE.Vector2(Math.sin(a) * r * 0.9 + 1e-4, Math.cos(a) * r * 0.8));
  }
  const g = new THREE.LatheGeometry(pts, 30),
    N = g.attributes.position,
    col = new Float32Array(N.count * 3),
    a = new THREE.Color('#5b3219'),
    b = new THREE.Color('#94623a'),
    w = new THREE.Color('#efe2c9'),
    c = new THREE.Color();
  for (let i = 0; i < N.count; i++) {
    const inner = Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) < r * 0.91,
      n = Math.sin(Math.atan2(N.getZ(i), N.getX(i)) * 23 + N.getY(i) * 90) * 0.5 + 0.5;
    c.copy(a).lerp(b, n * 0.6);
    if (inner) c.copy(w);
    c.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const CORD = 7;
interface Racer {
  a: Actor;
  z: number;
  shells: THREE.Mesh[];
  cords: THREE.InstancedMesh;
  x: number;
  feet: [number, number];
  from: [number, number];
  to: [number, number];
  k: [number, number];
  wob: number;
  steps: number;
  goals: { L: { pos: THREE.Vector3; weight: number }; R: { pos: THREE.Vector3; weight: number } };
}
export const createView: ViewFactory<KouhSim> = async (ctx, sim) => (sim.claps ? clapView(ctx, sim) : raceView(ctx, sim));
const raceView: ViewFactory<KouhSim> = async (ctx, sim) => {
  const root = ctx.root,
    ids = castList(ctx.cfg, 2),
    acts = await Promise.all(ids.map((id) => ctx.actor(id, true))),
    sg = shellGeo(0.105),
    sm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }),
    cg = new THREE.CylinderGeometry(0.007, 0.007, 1, 6),
    cm = new THREE.MeshStandardMaterial({ color: '#d8c096', roughness: 1 });
  const X0 = -R.course / 2,
    H = 0.088;
  const racers: Racer[] = acts.map((a, i) => {
    root.add(a.group);
    const z = i === 0 ? 0.75 : -0.75,
      shells = [0, 1].map(() => {
        const m = new THREE.Mesh(sg, sm);
        m.castShadow = m.receiveShadow = true;
        root.add(m);
        return m;
      }),
      cords = new THREE.InstancedMesh(cg, cm, 4);
    cords.castShadow = true;
    cords.frustumCulled = false;
    root.add(cords);
    a.teleport(X0, z, Math.PI / 2, H).play('shellStand', { fade: 0 });
    return {
      a,
      z,
      shells,
      cords,
      x: X0,
      feet: [X0, X0],
      from: [X0, X0],
      to: [X0, X0],
      k: [1, 1],
      wob: 0,
      steps: 0,
      goals: { L: { pos: v3(), weight: 1 }, R: { pos: v3(), weight: 1 } },
    };
  });
  root.add(
    chalk(X0 - 0.25, -1.5, X0 - 0.25, 1.5, 0.06),
    chalk(-X0 + 0.15, -1.5, -X0 + 0.15, 1.5, 0.1, '#f6ead8', 0.9),
    chalk(X0 - 0.25, 0, -X0 + 0.15, 0, 0.03, '#f6ead8', 0.35),
  );
  void CORD;
  let chart = sim.snapshot().chart,
    finished = false;
  const up = v3(0, 1, 0),
    d = v3(),
    m4 = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    A = v3(),
    B = v3(),
    camX = { v: X0 };
  const reset = () => {
    chart = sim.snapshot().chart;
    finished = false;
    racers.forEach((r) => {
      r.x = X0;
      r.feet = [X0, X0];
      r.from = [X0, X0];
      r.to = [X0, X0];
      r.k = [1, 1];
      r.steps = 0;
      r.wob = 0;
      r.a.teleport(X0, r.z, Math.PI / 2, H).play('shellStand', { fade: 0 });
      r.a.mood = 'grin';
    });
    camX.v = X0;
  };
  /** Progress is the score made visible: each clean beat is one stride. */
  const advance = (r: Racer, T: Track, n: number) => {
    const goal = X0 + (T.hits / n) * R.course;
    if (T.steps !== r.steps) {
      r.steps = T.steps;
      const f = T.lastLane;
      if (T.lastGrade === 'miss') r.wob = 1;
      else {
        r.from[f] = r.feet[f];
        r.to[f] = Math.max(r.feet[f], goal + 0.1);
        r.k[f] = 0;
      }
    }
  };
  return {
    events(ev) {
      for (const e of ev) {
        if (e.type === 'chart') reset();
        else if (e.type === 'stray') racers[sim.snapshot().player].wob = Math.max(racers[sim.snapshot().player].wob, 0.6);
        else if (e.type === 'finish') {
          finished = true;
          const s = sim.snapshot(),
            win = s.me.score >= s.rival.score;
          racers.forEach((r, i) => {
            const w = i === s.player ? win : !win;
            r.a.mood = w ? 'laugh' : 'grin';
          });
          ctx.world.celebrate(camX.v, 1.8, racers[s.player].z);
        } else if (e.type === 'mult') racers[sim.snapshot().player].a.mood = 'laugh';
      }
    },
    update(dt) {
      const s = sim.snapshot();
      racers.forEach((r, i) => {
        const mine = i === s.player,
          T = mine ? s.me : s.rival;
        if (!mine && s.rivalIndex === null) {
          r.a.group.visible = false;
          r.shells.forEach((m) => (m.visible = false));
          r.cords.visible = false;
          return;
        }
        r.a.group.visible = r.cords.visible = true;
        advance(r, T, chart.scored);
        r.wob *= Math.exp(-3.2 * dt);
        const lift = [0, 0];
        for (const f of [0, 1]) {
          if (r.k[f] < 1) {
            r.k[f] = Math.min(1, r.k[f] + dt / 0.2);
            const e = r.k[f] * r.k[f] * (3 - 2 * r.k[f]);
            r.feet[f] = r.from[f] + (r.to[f] - r.from[f]) * e;
            lift[f] = Math.sin(Math.PI * r.k[f]) * 0.15;
            if (r.k[f] >= 1) ctx.world.puff(r.feet[f], r.z + (f ? 0.12 : -0.12), 2, 0.4);
          }
        }
        const mid = (r.feet[0] + r.feet[1]) / 2,
          px = r.x;
        r.x += (mid - r.x) * damp(11, dt);
        r.a.pos.set(r.x, H, r.z);
        r.a.yaw = Math.PI / 2;
        void px;
        const sway = Math.sin(performance.now() * 0.019) * r.wob;
        r.a.modify = (p: Pose) => {
          p[P.lf + 2] = r.feet[0] - r.x;
          p[P.rf + 2] = r.feet[1] - r.x;
          p[P.lf + 1] = lift[0];
          p[P.rf + 1] = lift[1];
          p[P.hip] += (lift[1] - lift[0]) * 0.34 + sway * 0.05;
          p[P.hipR + 2] += sway * 9 + (lift[0] - lift[1]) * 28;
          p[P.sp + 2] -= sway * 13;
          p[P.sp] += r.wob * 8;
        };
        if (finished && r.a.mood === 'laugh') {
          r.a.modify = (p) => {
            p[P.sp] -= 6;
            p[P.hd] -= 8;
          };
        }
        for (const f of [0, 1]) {
          const g = f ? r.goals.R : r.goals.L,
            sx = f ? -1 : 1;
          g.pos.set(sx * 0.285, 0.8 + lift[f] * 1.05 + Math.abs(sway) * 0.05, r.feet[f] - r.x + 0.24);
          g.weight = 1;
        }
        r.a.goals.L = r.goals.L;
        r.a.goals.R = r.goals.R;
        r.a.lookAt = A.set(r.x + 1.7, 0.45, r.z).clone();
        r.a.update(dt);
        for (const f of [0, 1]) {
          const sh = r.shells[f];
          sh.visible = true;
          const fx = r.feet[f] + 0.02,
            fz = r.z + (f ? 0.115 : -0.115);
          sh.position.set(fx, lift[f] + 0.001, fz);
          sh.rotation.set(0, 0, lift[f] * 0.9);
          r.a.hand(f ? 'R' : 'L', B, 0.06, 0.03);
          for (const k of [0, 1]) {
            A.set(fx + (k ? 0.06 : -0.06), lift[f] + 0.07, fz);
            d.subVectors(B, A);
            const L = d.length();
            q.setFromUnitVectors(up, d.normalize());
            m4.compose(A.clone().addScaledVector(d, L / 2), q, v3(1, L, 1));
            r.cords.setMatrixAt(f * 2 + k, m4);
          }
        }
        r.cords.instanceMatrix.needsUpdate = true;
      });
      camX.v += (racers[s.player].x - camX.v) * damp(5, dt);
    },
    shot(portrait): Shot {
      const r = racers[sim.snapshot().player];
      return {
        at: v3(camX.v + 0.3, 0.84, r.z * 0.3),
        yaw: 0.56,
        pitch: 0.17,
        w: portrait ? 2.5 : 3.8,
        h: 2.25,
        fov: 34,
        ease: 7,
      };
    },
    dispose() {
      acts.forEach((a) => a.dispose());
      racers.forEach((r) => {
        r.shells.forEach((m) => m.removeFromParent());
        r.cords.removeFromParent();
        r.cords.dispose();
      });
      [sg, sm, cg, cm].forEach((x) => x.dispose());
    },
  } satisfies GameView;
};
const POSE = CLAPS.map(([o, c]) => [makePose(o), makePose(c)] as const);
const clapView: ViewFactory<KouhSim> = async (ctx, sim) => {
  const root = ctx.root,
    ids = castList(ctx.cfg, 4),
    acts = await Promise.all(ids.map((id, i) => ctx.actor(id, i < 2)));
  acts.forEach((a) => root.add(a.group));
  const sg = shellGeo(0.075),
    sm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }),
    shells = acts.slice(0, 2).map(() =>
      [0, 1].map(() => {
        const m = new THREE.Mesh(sg, sm);
        m.castShadow = true;
        root.add(m);
        return m;
      }),
    );
  acts[2].teleport(-2.0, -1.1, 0.5).play('clapLoop', { fade: 0 });
  acts[3].teleport(2.1, -1.0, -0.5).play('clapLoop', { fade: 0 });
  const A = v3(),
    f = v3(),
    palm = v3(),
    q = new THREE.Quaternion(),
    up = v3(0, 1, 0);
  let player = -1;
  const snap = [0, 0];
  const place = (p: number) => {
    player = p;
    acts[p].teleport(-0.5, 0.5, 0.16).play('ready', { fade: 0 });
    acts[1 - p].teleport(1.05, -0.35, -0.2).play('ready', { fade: 0 });
  };
  place(sim.snapshot().player);
  /** Arms travel to the next place, then close so the shells meet exactly on the beat. */
  const drive = (p: Pose, t: number, hit: number) => {
    const N = sim.snapshot().chart.notes;
    let i = N.findIndex((n) => n.t > t);
    if (i < 0) i = N.length;
    const nx = N[i],
      pr = N[i - 1];
    if (!nx && pr) {
      const k = Math.min(1, (t - pr.t) / 0.5);
      lerpPose(p, POSE[pr.pos][1], 1 - k, p);
      return;
    }
    const span = pr ? Math.min(1.1, nx.t - pr.t) : 0.9,
      u = 1 - (nx.t - t) / span;
    if (u < 0) {
      if (pr) lerpPose(p, POSE[pr.pos][0], Math.max(0, 1 - (t - pr.t) * 2), p);
      return;
    }
    const a = pr && nx.t - pr.t < 1.2 ? POSE[pr.pos][1] : p;
    const mv = Math.min(1, u / 0.62),
      e = mv * mv * (3 - 2 * mv),
      cl = Math.max(0, (u - 0.62) / 0.38) ** 2 * (hit > 0.5 ? 1 : 0.9);
    const mid = lerpPose(a, POSE[nx.pos][0], e, new Float32Array(p.length));
    lerpPose(mid, POSE[nx.pos][1], cl, p);
  };
  return {
    events(ev) {
      for (const e of ev) {
        if (e.type === 'knock') {
          snap[0] = 1;
          acts[player].mood = e.v === 1 ? 'laugh' : 'grin';
        } else if (e.type === 'rivalKnock') snap[1] = 1;
        else if (e.type === 'wobble') acts[player].mood = 'oh';
        else if (e.type === 'finish') {
          acts.slice(2).forEach((a) => {
            a.play('cheer', { fade: 0.2 });
            a.mood = 'laugh';
          });
          ctx.world.celebrate(0, 1.9, 0.3);
        }
      }
    },
    update(dt) {
      const s = sim.snapshot();
      if (s.player !== player) place(s.player);
      snap[0] *= Math.exp(-8 * dt);
      snap[1] *= Math.exp(-8 * dt);
      [player, 1 - player].forEach((id, k) => {
        const a = acts[id];
        a.group.visible = k === 0 || s.rivalIndex !== null;
        shells[id].forEach((m) => (m.visible = a.group.visible));
        a.modify = (p) => {
          drive(p, s.time, snap[k]);
          p[P.hip + 1] -= Math.abs(Math.sin(s.time * 3)) * 0.01;
        };
        a.lookAt = k ? null : A.set(0, 1.5, 5).clone();
        a.update(dt);
        for (const h of [0, 1]) {
          const side = h ? 'R' : 'L',
            m = shells[id][h];
          a.hand(side, A, 0.07, 0.03);
          a.hand(side, f, 0.07, 0.13);
          palm.subVectors(f, A).normalize();
          q.setFromUnitVectors(up, palm.negate());
          m.quaternion.copy(q);
          m.position.copy(A).addScaledVector(palm, -0.045);
        }
      });
      acts.slice(2).forEach((a) => {
        a.lookAt = acts[player].joint('head', v3());
        a.update(dt);
      });
    },
    shot(portrait): Shot {
      return {
        at: v3(portrait ? -0.3 : 0.15, 1.0, 0.2),
        yaw: 0.26,
        pitch: 0.1,
        w: portrait ? 1.9 : 3.3,
        h: 2.35,
        fov: 32,
        ease: 4,
      };
    },
    dispose() {
      acts.forEach((a) => a.dispose());
      shells.flat().forEach((m) => m.removeFromParent());
      sg.dispose();
      sm.dispose();
    },
  } satisfies GameView;
};
