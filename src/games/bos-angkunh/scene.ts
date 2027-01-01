import * as THREE from 'three';
import { groundRing } from '@/scene/props';
import { Dots, type GameView, type Shot, type ViewFactory, castList, chalk, damp, disposeTree, v3 } from '@/scene/view';
import { RULES as R } from './rules';
import type { BosSim, BosState } from './sim';

/** A polished angkunh seed: round, flattened, with a slightly raised heart and a pale scar on the rim. */
function seedGeometry() {
  const r = R.radius,
    h = R.thick / 2,
    pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) {
    const a = -Math.PI / 2 + (i / 14) * Math.PI,
      c = Math.cos(a),
      s = Math.sin(a);
    pts.push(new THREE.Vector2(r * (0.72 * c ** 0.55 + 0.28 * c), h * Math.sign(s) * Math.abs(s) ** 0.8 * (1.25 - 0.25 * c)));
  }
  pts[0].x = pts[14].x = 0.0001;
  const g = new THREE.LatheGeometry(pts, 44),
    P = g.attributes.position,
    col = new Float32Array(P.count * 3);
  const a = new THREE.Color('#3a130a'),
    b = new THREE.Color('#8a3c1c'),
    scar = new THREE.Color('#c99a62'),
    c = new THREE.Color();
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i),
      z = P.getZ(i),
      d = Math.hypot(x, z) / r,
      ang = Math.atan2(z, x);
    const wob = 1 + 0.035 * Math.cos(ang * 2 + 0.6) + 0.02 * Math.cos(ang * 3);
    P.setXYZ(i, x * wob, P.getY(i), z * wob);
    c.copy(b).lerp(a, Math.min(1, d ** 2 * 0.9 + 0.12 * Math.sin(ang * 5 + d * 9)));
    if (d > 0.82 && Math.abs(ang) < 0.28) c.lerp(scar, 0.75);
    c.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
/** Results are filmed toward the village, whoever wins. */
const WIN_YAW = -0.25;
export const createView: ViewFactory<BosSim> = async (ctx, sim) => {
  const root = ctx.root,
    ids = castList(ctx.cfg, 4),
    [a0, a1, f0, f1] = await Promise.all(ids.map((id, i) => ctx.actor(id, i < 2)));
  const who = [a0, a1],
    all = [a0, a1, f0, f1];
  all.forEach((a) => root.add(a.group));
  const X = R.laneX;
  who.forEach((a, i) => a.teleport(X[i] + 0.12, R.throwZ, Math.PI).play('crouchAim', { fade: 0 }));
  f0.teleport(-3.5, -3.2, 0.9).play('idle', { fade: 0 });
  f1.teleport(3.5, -3.3, -0.9).play('idle', { fade: 0 });
  const geo = seedGeometry(),
    mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
    pool = Array.from({ length: 11 }, () => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = true;
      m.visible = false;
      root.add(m);
      return m;
    }),
    shot = pool[10];
  const mg = new THREE.SphereGeometry(0.085, 18, 10, 0, 6.283, 0, 1.57).scale(1, 0.2, 0.62),
    mm = new THREE.MeshStandardMaterial({ color: '#8a4322', roughness: 1 }),
    mounds = Array.from({ length: 10 }, () => {
      const m = new THREE.Mesh(mg, mm);
      m.receiveShadow = true;
      root.add(m);
      return m;
    });
  for (const x of X) {
    root.add(chalk(x - 0.75, R.throwZ - 0.34, x + 0.75, R.throwZ - 0.34));
  }
  const dots = new Dots(9, 0.016),
    mark = groundRing(0.075, 0.1, '#f3c862', 0.95),
    active = groundRing(0.4, 0.43, '#fff3dc', 0.5);
  active.scale.set(2.35, 1, 1.15);
  root.add(dots.mesh, mark, active);
  type Q = { p: THREE.Vector3; q: THREE.Quaternion };
  const pv: Q[] = Array.from({ length: 11 }, () => ({ p: v3(), q: new THREE.Quaternion() })),
    cu: Q[] = Array.from({ length: 11 }, () => ({ p: v3(), q: new THREE.Quaternion() }));
  const hand = v3(),
    look = v3(0, 0.1, R.rowZ),
    home = new Map<string, { x: number; z: number }>();
  let flicked = false,
    lastShot = 0,
    impact = 0;
  const read = (s: BosState) => {
    s.targets.forEach((t, i) => {
      cu[i].p.set(t.x, t.y, t.z);
      cu[i].q.set(t.qx, t.qy, t.qz, t.qw);
      const k = `${s.practice}-${t.lane}-${t.index}`;
      if (!home.has(k)) home.set(k, { x: t.x, z: t.z });
    });
    if (s.shot) {
      cu[10].p.set(s.shot.x, s.shot.y, s.shot.z);
      cu[10].q.set(s.shot.qx, s.shot.qy, s.shot.qz, s.shot.qw);
    }
  };
  read(sim.snapshot());
  cu.forEach((c, i) => {
    pv[i].p.copy(c.p);
    pv[i].q.copy(c.q);
  });
  return {
    tick() {
      const s = sim.snapshot();
      cu.forEach((c, i) => {
        pv[i].p.copy(c.p);
        pv[i].q.copy(c.q);
      });
      read(s);
      if (s.shotId !== lastShot) {
        lastShot = s.shotId;
        pv[10].p.copy(cu[10].p);
        pv[10].q.copy(cu[10].q);
      }
    },
    events(ev) {
      const s = sim.snapshot();
      for (const e of ev) {
        if (e.type === 'windup') {
          who[e.p!].play('flick', { fade: 0.05, restart: true, then: 'crouchAim' });
          flicked = false;
        } else if (e.type === 'launch') {
          flicked = true;
          impact = 0;
        } else if (e.type === 'knock') {
          ctx.world.puff(e.x ?? 0, e.z ?? 0, 3, 0.5);
          if (!impact) impact = 1;
        } else if (e.type === 'skip') ctx.world.puff(e.x ?? 0, e.z ?? 0, 3, 0.45);
        else if (e.type === 'tip' && e.flag) {
          who[s.practice ? 0 : s.player].mood = 'laugh';
          f0.play('clapLoop', { fade: 0.2 });
          f0.mood = 'grin';
        } else if (e.type === 'clear') {
          ctx.world.celebrate(X[e.p!], 1, R.rowZ);
          [f0, f1].forEach((f) => f.play('cheer', { fade: 0.2 }));
        } else if (e.type === 'matchEnd') {
          const o = sim.outcome();
          if (o)
            who.forEach((a, i) => {
              const w = o.winners.includes(i);
              a.play(w ? 'cheer' : 'clapLoop', { fade: 0.4 });
              a.mood = w ? 'laugh' : 'grin';
            });
        }
      }
    },
    update(dt, alpha) {
      const s = sim.snapshot(),
        me = who[s.player],
        other = who[1 - s.player];
      if (s.phase === 'survey' && s.pt < 0.1) {
        all.forEach((a) => (a.mood = 'calm'));
        f0.idle(0.4);
        f1.idle(0.4);
        impact = 0;
      }
      if (sim.done) who.forEach((w) => w.turnTo(WIN_YAW - 0.3, dt, 5));
      else {
        if (me.current !== 'flick' && me.current !== 'crouchAim') me.play('crouchAim', { fade: 0.45 });
        if (other.current !== 'idle') other.play('idle', { fade: 0.45 });
      }
      const lane = s.practice ? 0 : s.player;
      active.position.x += (X[lane] - active.position.x) * damp(8, dt);
      active.position.z = R.rowZ + 0.12;
      active.visible = s.phase !== 'roll';
      s.targets.forEach((t, i) => {
        const m = pool[i];
        m.visible = true;
        m.position.lerpVectors(pv[i].p, cu[i].p, alpha);
        m.quaternion.slerpQuaternions(pv[i].q, cu[i].q, alpha);
        const h = home.get(`${s.practice}-${t.lane}-${t.index}`);
        mounds[i].visible = !!h;
        if (h) mounds[i].position.set(h.x, 0, h.z);
      });
      for (let i = s.targets.length; i < 10; i++) {
        pool[i].visible = false;
        mounds[i].visible = false;
      }
      if (!sim.done) me.yaw = Math.PI - (s.phase === 'aim' || s.phase === 'flick' ? s.yaw * 0.9 : 0);
      const pull = s.phase === 'aim' ? s.power : 0;
      me.modify = (p) => {
        p[16] += pull * 0.05;
        p[17] -= pull * 0.2;
      };
      other.modify = null;
      other.pos.set(s.player ? -2.5 : 2.6, 0, -2.5);
      if (!sim.done) other.turnTo(Math.atan2(X[s.player] - other.pos.x, R.rowZ - other.pos.z), dt, 8);
      me.pos.set(X[s.player] + 0.1, 0, R.throwZ);
      const live = s.phase === 'roll' || (s.phase === 'judge' && !!s.shot);
      look.lerp(live ? cu[10].p : hand.set(X[lane], 0.1, R.rowZ), damp(9, dt));
      all.forEach((a) => {
        a.lookAt = sim.done && who.includes(a) ? null : look;
        a.update(dt);
      });
      me.mood = s.charging ? 'focus' : me.mood;
      shot.visible = s.phase !== 'survey' || s.pt > 0.3;
      if (live && flicked) {
        shot.position.lerpVectors(pv[10].p, cu[10].p, alpha);
        shot.quaternion.slerpQuaternions(pv[10].q, cu[10].q, alpha);
      } else if (!live) {
        me.hand('R', hand, 0.11, 0.02);
        shot.position.copy(hand);
        shot.rotation.set(0.2, 0, 0.35);
      }
      if (s.phase === 'aim' && s.charging) {
        const L = 0.5 + s.power * 0.5,
          x0 = X[lane],
          z0 = R.throwZ - 0.5,
          path: number[] = [];
        for (let i = 0; i <= 8; i++) {
          const k = (i / 8) * L;
          path.push(x0 + Math.sin(s.yaw) * k, 0.03 + 0.12 * (1 - i / 8), z0 - Math.cos(s.yaw) * k);
        }
        dots.path(path);
      } else dots.hide();
      mark.visible = !!s.deflect && (s.phase === 'roll' || s.phase === 'judge');
      if (s.deflect) mark.position.set(s.deflect.x, 0.015, s.deflect.z);
      if (impact) impact += dt;
    },
    shot(portrait): Shot {
      const s = sim.snapshot(),
        x = X[s.practice ? 0 : s.player];
      if (sim.done) {
        const w = who[sim.outcome()?.winners[0] ?? 0];
        return { at: v3(w.pos.x, 0.95, w.pos.z), yaw: WIN_YAW, pitch: 0.14, w: 2.6, h: 2.5, fov: 32, ease: 3 };
      }
      if (s.look || (s.phase === 'survey' && s.pt < 0.75))
        return { at: v3(x * 0.55, 0.15, -0.5), yaw: 0.18, pitch: 0.62, w: portrait ? 2.9 : 5, h: 2.9, fov: 36, ease: 4 };
      if (impact > 0.15 || s.phase === 'judge')
        return { at: v3(x, 0.1, R.rowZ + 0.1), yaw: 0.32, pitch: 0.5, w: 2.3, h: 1.75, fov: 34, ease: 3.2 };
      return { at: v3(x + 0.1, 0.36, 0.25), yaw: 0.42, pitch: 0.3, w: 2.35, h: 2.2, fov: 40, ease: 4 };
    },
    dispose() {
      all.forEach((a) => a.dispose());
      pool.forEach((m) => m.removeFromParent());
      mounds.forEach((m) => m.removeFromParent());
      geo.dispose();
      mat.dispose();
      mg.dispose();
      mm.dispose();
      [dots.mesh, mark, active].forEach(disposeTree);
    },
  } satisfies GameView;
};
