import * as THREE from 'three';
import type { Actor } from '@/scene/actor';
import { CLIPS } from '@/scene/clips';
import { P, type Pose } from '@/scene/pose';
import { groundRing } from '@/scene/props';
import { type GameView, type Shot, type ViewFactory, castList, damp, disposeTree, v3 } from '@/scene/view';
import { RULES as R } from './rules';
import type { ChabSim } from './sim';

const ARMS = [
    P.lh,
    P.lh + 1,
    P.lh + 2,
    P.rh,
    P.rh + 1,
    P.rh + 2,
    P.le,
    P.le + 1,
    P.le + 2,
    P.re,
    P.re + 1,
    P.re + 2,
    P.lc,
    P.rc,
    P.ls,
    P.rs,
  ],
  HANDS = [...Array(6).keys()]
    .map((i) => P.lhf + i)
    .concat(
      [...Array(6).keys()].map((i) => P.rhf + i),
      P.lw,
      P.rw,
    );
/** Keep the legs of the running cycle, borrow arms from another pose. */
const wear = (p: Pose, from: Pose, w: number) => {
  for (const i of ARMS) p[i] += (from[i] - p[i]) * w;
  for (const i of HANDS) p[i] = w > 0.5 ? from[i] : p[i];
};
const GUARD = CLIPS.henGuard.keys[0].pose,
  BLOCK = CLIPS.henBlock.keys[0].pose,
  HAWK = CLIPS.hawk.keys[0].pose,
  LUNGE = CLIPS.hawkLunge.keys[0].pose;
export const createView: ViewFactory<ChabSim> = async (ctx, sim) => {
  const root = ctx.root,
    ids = castList(ctx.cfg, 6),
    acts = await Promise.all(ids.map((id, i) => ctx.actor(id, i < 2)));
  acts.forEach((a) => {
    root.add(a.group);
    a.walk(0);
  });
  const arena = new THREE.Mesh(
    new THREE.RingGeometry(R.arena + 0.86, R.arena + 0.91, 96).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#f6ead8', transparent: true, opacity: 0.5, roughness: 1, depthWrite: false }),
  );
  arena.position.y = 0.008;
  root.add(arena);
  const tailRing = groundRing(0.3, 0.37, '#f3c862', 0.95),
    shield = new THREE.Mesh(
      new THREE.RingGeometry(0.98, 1.08, 40, 1, -0.95, 1.9).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#fff3dc', transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
    ),
    path = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5),
      new THREE.MeshBasicMaterial({ color: '#c83e37', transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
    );
  root.add(tailRing, shield, path);
  shield.position.y = 0.016;
  path.position.y = 0.013;
  let hen!: Actor,
    hawk!: Actor,
    chicks: Actor[] = [],
    player = -1,
    block = 0,
    lunge = 0,
    lean = 0,
    caught = 0;
  const goals = Array.from({ length: R.chicks }, () => ({ L: { pos: v3(), weight: 1 }, R: { pos: v3(), weight: 1 } }));
  const c = v3(),
    at = v3(0, 0.8, 0),
    tmp = v3();
  let span = 5;
  const you = groundRing(0.42, 0.49, '#c83e37', 0.95);
  root.add(you);
  const setup = (p: number) => {
    player = p;
    hen = acts[p];
    hawk = acts[ctx.cfg.players.length > 1 ? 1 - p : 1];
    chicks = acts.filter((a) => a !== hen && a !== hawk);
    acts.forEach((a) => {
      a.goals.L = a.goals.R = null;
      a.modify = null;
      a.walk(0.2);
      a.strafe = true;
      a.lookAt = null;
    });
    hen.modify = (q) => {
      wear(q, GUARD, 1);
      if (block > 0.02) {
        wear(q, BLOCK, block);
        q[P.hip + 1] -= 0.05 * block;
      }
    };
    hawk.modify = (q) => {
      wear(q, HAWK, 1 - lunge);
      if (lunge > 0.02) wear(q, LUNGE, lunge);
      q[P.sp] += 12 + lunge * 8;
      q[P.hd] -= 14;
      q[P.sp + 1] += lean * 34;
      q[P.hipR + 1] += lean * 16;
      q[P.hip] += lean * 0.1;
      q[P.hip + 1] -= 0.06 + Math.abs(lean) * 0.06;
    };
    hen.mood = 'focus';
    hawk.mood = 'smirk';
    chicks.forEach((a, i) => {
      a.mood = i === 3 ? 'oh' : 'grin';
    });
  };
  setup(sim.snapshot().henOf);
  const put = (a: Actor, b: { x: number; z: number; yaw: number }, dt: number, k = 24) => {
    if (Math.hypot(a.pos.x - b.x, a.pos.z - b.z) > 1.5) a.teleport(b.x, b.z, b.yaw);
    a.pos.x += (b.x - a.pos.x) * damp(k, dt);
    a.pos.z += (b.z - a.pos.z) * damp(k, dt);
    a.turnTo(b.yaw, dt, 16);
  };
  return {
    events(ev) {
      for (const e of ev) {
        if (e.type === 'blocked') {
          hawk.mood = 'oh';
          hen.mood = 'laugh';
          ctx.world.puff(e.x!, e.z!, 8, 1.3);
        } else if (e.type === 'dash') {
          ctx.world.puff(hawk.pos.x, hawk.pos.z, 6, 1.2);
          chicks.forEach((a) => (a.mood = 'oh'));
        } else if (e.type === 'telegraph') {
          hawk.mood = 'focus';
          hen.mood = 'focus';
        } else if (e.type === 'feint') {
          hawk.mood = 'smirk';
          chicks.forEach((a) => (a.mood = 'laugh'));
        } else if (e.type === 'tail') {
          caught = 0.01;
          chicks[3].mood = 'laugh';
          hawk.mood = 'laugh';
          hen.mood = 'oh';
        } else if (e.type === 'safe') {
          [hen, ...chicks].forEach((a, i) => {
            a.modify = null;
            a.goals.L = a.goals.R = null;
            a.play(i % 2 ? 'clapLoop' : 'cheer', { fade: 0.25 });
            a.mood = 'laugh';
          });
          hawk.modify = null;
          hawk.play('sheepish', { fade: 0.3 });
          hawk.mood = 'grin';
          ctx.world.celebrate(hen.pos.x, 1.8, hen.pos.z);
        }
      }
    },
    update(dt) {
      const s = sim.snapshot();
      if (s.henOf !== player || (s.phase === 'intro' && s.pt < 0.05 && hen.current !== 'walk')) {
        setup(s.henOf);
        caught = 0;
      }
      const live = s.phase !== 'over';
      put(hen, s.hen, dt);
      put(hawk, s.hawk, dt);
      chicks.forEach((a, i) => put(a, s.chain[i], dt, 20 - i));
      block += ((s.blockT >= 0 ? 1 : 0) - block) * damp(s.blockT >= 0 ? 26 : 9, dt);
      lunge += ((s.hawkPhase === 'dash' ? 1 : 0) - lunge) * damp(12, dt);
      lean += ((s.hawkPhase === 'telegraph' ? s.dir : 0) - lean) * damp(s.hawkPhase === 'telegraph' ? 11 : 6, dt);
      if (caught) {
        caught += dt;
        if (caught > 0.5 && hen.modify) {
          hen.modify = hawk.modify = null;
          chicks.forEach((a) => (a.goals.L = a.goals.R = null));
          hen.play('sheepish', { fade: 0.3 });
          hawk.play('cheer', { fade: 0.25 });
          chicks.forEach((a) => a.play('laugh', { fade: 0.3 }));
        }
      }
      hen.lookAt = hawk.joint('head', v3());
      const tail = chicks[chicks.length - 1];
      hawk.lookAt = tail.joint('chest' in tail.rig.p ? 'chest' : 'head', v3());
      hen.update(dt);
      hawk.update(dt);
      let prev = hen;
      chicks.forEach((a, i) => {
        const ahead = prev;
        if (live && a.modify === null && a.current === 'walk') {
          ahead.joint('hips', tmp);
          const g = goals[i];
          a.toLocal(tmp, tmp);
          g.L.pos.set(tmp.x * 0.7 + 0.13, tmp.y + 0.1, Math.min(0.5, tmp.z - 0.1));
          g.R.pos.set(tmp.x * 0.7 - 0.13, tmp.y + 0.1, Math.min(0.5, tmp.z - 0.1));
          a.goals.L = g.L;
          a.goals.R = g.R;
        }
        a.lookAt = i === chicks.length - 1 || s.danger > 0.5 ? hawk.joint('head', v3()) : null;
        a.update(dt);
        prev = a;
      });
      const mine = s.henOf === (sim.cfg.live ? sim.viewer : s.player) ? hen : hawk;
      you.visible = live;
      you.position.set(mine.pos.x, 0.0145, mine.pos.z);
      tailRing.visible = live;
      tailRing.position.set(tail.pos.x, 0.014, tail.pos.z);
      (tailRing.material as THREE.MeshBasicMaterial).color.set(s.danger > 0.62 ? '#c83e37' : '#f3c862');
      tailRing.scale.setScalar(1 + (s.danger > 0.62 ? Math.sin(performance.now() * 0.02) * 0.1 : 0));
      shield.position.x = hen.pos.x;
      shield.position.z = hen.pos.z;
      shield.rotation.y = hen.yaw - Math.PI / 2;
      (shield.material as THREE.MeshBasicMaterial).opacity = block * 0.95;
      const g = Math.hypot(tail.pos.x - hawk.pos.x, tail.pos.z - hawk.pos.z);
      path.position.x = hawk.pos.x;
      path.position.z = hawk.pos.z;
      path.rotation.y = Math.atan2(tail.pos.x - hawk.pos.x, tail.pos.z - hawk.pos.z);
      path.scale.set(1, 1, Math.max(0.1, g));
      const hl = caught && caught < 2;
      (path.material as THREE.MeshBasicMaterial).opacity +=
        ((hl ? 0.55 : 0) - (path.material as THREE.MeshBasicMaterial).opacity) * damp(10, dt);
      c.set((hen.pos.x + tail.pos.x + hawk.pos.x) / 3, 0.75, (hen.pos.z + tail.pos.z + hawk.pos.z) / 3);
      at.lerp(c, damp(2.2, dt));
      let far = 2.2;
      for (const a of [hen, tail, hawk]) far = Math.max(far, Math.hypot(a.pos.x - at.x, a.pos.z - at.z) + 0.9);
      span += (far - span) * damp(1.8, dt);
    },
    shot(portrait): Shot {
      return {
        at: at.clone(),
        yaw: 0,
        pitch: portrait ? 0.86 : 0.7,
        w: span * 2,
        h: Math.max(3.4, span * (portrait ? 2 : 1.6)),
        fov: 36,
        ease: 5,
      };
    },
    dispose() {
      acts.forEach((a) => a.dispose());
      [arena, you, tailRing, shield, path].forEach(disposeTree);
    },
  } satisfies GameView;
};
