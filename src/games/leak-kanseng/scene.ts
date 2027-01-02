import * as THREE from 'three';
import type { Actor } from '@/scene/actor';
import { Chhoung, groundRing } from '@/scene/props';
import { type GameView, type Shot, type ViewFactory, castList, chalk, damp, disposeTree, v3 } from '@/scene/view';
import { RULES as R, seatAngle } from './rules';
import type { LeakRingSim } from './classic';
import { ringView } from './ring-scene';
import type { LeakSim } from './sim';

/** Ground position for a path angle. Angles grow anticlockwise seen from above. */
const px = (a: number, r: number) => Math.cos(a) * r,
  pz = (a: number, r: number) => -Math.sin(a) * r;
const wedge = (fill: boolean) => {
  const g = fill ? new THREE.RingGeometry(0.42, 1.0, 28, 1, -0.55, 1.1) : new THREE.RingGeometry(0.94, 1.0, 28, 1, -0.55, 1.1);
  return new THREE.Mesh(
    g.rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: fill ? '#c83e37' : '#f3c862',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    }),
  );
};
export const createView: ViewFactory<LeakSim | LeakRingSim> = async (ctx, sim) =>
  'ring' in sim ? ringView(ctx, sim) : arcadeView(ctx, sim);
const arcadeView: ViewFactory<LeakSim> = async (ctx, sim) => {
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
  let walker!: Actor,
    sitters: Actor[] = [],
    key = '';
  const scarf = new Chhoung();
  root.add(scarf.group);
  scarf.group.scale.setScalar(1);
  const fills = Array.from({ length: R.sitters }, () => wedge(true)),
    lines = Array.from({ length: R.sitters }, () => wedge(false));
  [...fills, ...lines].forEach((m, i) => {
    const a = seatAngle(i % R.sitters);
    m.position.set(px(a, R.ring), 0.014, pz(a, R.ring));
    m.rotation.y = a;
    m.renderOrder = 2;
    root.add(m);
  });
  const pick = groundRing(0.36, 0.42, '#fff3dc', 0.95),
    seat = groundRing(0.38, 0.46, '#f3c862', 0.95);
  const you = groundRing(0.44, 0.52, '#c83e37', 0.95);
  root.add(pick, seat, you);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(R.path - 0.02, R.path + 0.02, 96).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#f6ead8', transparent: true, opacity: 0.4, roughness: 1, depthWrite: false }),
  );
  ring.position.y = 0.008;
  root.add(ring);
  void chalk;
  const setup = (player: number, run: number, who = player) => {
    key = `${player}-${run}`;
    const w = ctx.cfg.players[who]?.avatar ?? ids[1];
    walker = acts.get(w)!;
    sitters = ids.filter((i) => i !== w).map((i) => acts.get(i)!);
    sitters.forEach((a, i) => {
      const g = seatAngle(i);
      a.teleport(px(g, R.ring), pz(g, R.ring), Math.atan2(-px(g, 1), -pz(g, 1))).play(i % 3 === 1 ? 'sitChat' : 'sit', {
        fade: 0,
      });
      a.mood = i % 3 ? 'grin' : 'calm';
      a.lookAt = null;
      a.modify = null;
    });
  };
  const s0 = sim.snapshot();
  setup(s0.player, s0.run, s0.walker);
  const pos = v3(),
    hand = v3(),
    cen = v3(0, 0.9, 0);
  let ang = s0.angle,
    chase = 0,
    dropped = false,
    dropT = 0,
    seated = false;
  const place = (a: Actor, g: number, r: number) => {
    a.pos.set(px(g, r), 0, pz(g, r));
    a.yaw = Math.atan2(-Math.sin(g), -Math.cos(g));
  };
  place(walker, ang, R.path);
  walker.teleport(walker.pos.x, walker.pos.z, walker.yaw);
  return {
    events(ev) {
      const s = sim.snapshot();
      for (const e of ev) {
        if (e.type === 'fake') walker.play('drop', { fade: 0.1 });
        else if (e.type === 'drop') {
          walker.play('drop', { fade: 0.1 });
          dropped = true;
          dropT = 0;
          walker.mood = 'smirk';
          sitters[(e.i! + 4) % 8].mood = 'oh';
        } else if (e.type === 'notice') {
          sitters[e.i!].play('sitNotice', { fade: 0.1, restart: true });
          sitters[e.i!].mood = 'oh';
          walker.mood = 'oh';
          chase = s.seated === undefined ? 0 : 0.25;
          dropped = true;
        } else if (e.type === 'step') ctx.world.puff(walker.pos.x, walker.pos.z, 2, 0.5);
        else if (e.type === 'stumble') ctx.world.puff(walker.pos.x, walker.pos.z, 4, 0.9);
        else if (e.type === 'seat') {
          seated = true;
          walker.mood = 'laugh';
          sitters.forEach((a, i) => {
            if (i !== s.target) {
              a.play('sitLaugh', { fade: 0.2 });
              a.mood = 'laugh';
            }
          });
        } else if (e.type === 'reclaim') {
          walker.play('grab', { fade: 0.1, then: 'cheer' });
          walker.mood = 'laugh';
          sitters.forEach((a) => {
            a.play('sitLaugh', { fade: 0.25 });
            a.mood = 'laugh';
          });
          ctx.world.celebrate(walker.pos.x, 1.6, walker.pos.z);
        } else if (e.type === 'tagged') {
          walker.play('sheepish', { fade: 0.15 });
          walker.mood = 'sad';
          sitters[e.i!].play('fistPump', { fade: 0.15 });
          sitters[e.i!].mood = 'laugh';
          sitters.forEach((a, i) => {
            if (i !== e.i) {
              a.play('sitLaugh', { fade: 0.3 });
              a.mood = 'laugh';
            }
          });
        } else if (e.type === 'laps') {
          walker.play('sheepish', { fade: 0.2 });
          walker.mood = 'sad';
        }
      }
    },
    update(dt) {
      const s = sim.snapshot();
      if (key !== `${s.player}-${s.run}`) {
        setup(s.player, s.run, s.walker);
        ang = s.angle;
        dropped = seated = false;
        place(walker, ang, R.path);
        walker.teleport(walker.pos.x, walker.pos.z, walker.yaw);
        walker.mood = 'grin';
      }
      if (Math.abs(s.angle - ang) > 1) ang = s.angle;
      ang += (s.angle - ang) * damp(30, dt);
      const moving = s.phase === 'walk' || s.phase === 'away' || s.phase === 'chase';
      if (moving) {
        place(walker, ang, R.path);
        if (!(walker.current === 'drop' && dropT < 0.42)) walker.walk(0.15);
        walker.sneak += ((s.sneaking ? 1 : 0) - walker.sneak) * damp(9, dt);
        walker.mood = s.phase === 'walk' ? (s.sneaking ? 'focus' : 'smirk') : walker.mood;
      } else if (s.phase === 'ready') walker.play('idle', { fade: 0.2 });
      if (seated) {
        const g = seatAngle(s.target);
        walker.pos.lerp(pos.set(px(g, R.ring), 0, pz(g, R.ring)), damp(9, dt));
        walker.turnTo(Math.atan2(-px(g, 1), -pz(g, 1)), dt, 9);
        walker.play('sitLaugh', { fade: 0.35 });
      }
      sitters.forEach((a, i) => {
        const m = s.moods[i],
          tgt = i === s.target && (s.phase === 'chase' || (s.phase === 'end' && s.chaser));
        if (!tgt && s.phase !== 'end' && s.phase !== 'ready')
          a.play(m === 'calm' ? (i % 3 === 1 ? 'sitChat' : 'sit') : 'sitAlert', { fade: m === 'warn' ? 0.5 : 0.35 });
        if (!tgt && s.phase !== 'end') {
          a.mood = m === 'listen' ? 'focus' : i % 3 ? 'grin' : 'calm';
          const nb = sitters[(i + (i % 2 ? 7 : 1)) % 8];
          a.lookAt = m === 'calm' ? (i % 3 ? nb.joint('head', v3()) : null) : cen;
        }
        const k = tgt || s.phase === 'end' || s.seated !== undefined ? 0 : m === 'listen' ? 1 : m === 'warn' ? 0.55 : 0,
          L = lines[i].material as THREE.MeshBasicMaterial,
          F = fills[i].material as THREE.MeshBasicMaterial;
        L.opacity += (k * 0.95 - L.opacity) * damp(9, dt);
        F.opacity +=
          ((m === 'listen' && k ? 0.34 + s.suspicion[i] * 0.4 : s.suspicion[i] * 0.3 * (k ? 1 : 0)) - F.opacity) * damp(9, dt);
      });
      if (s.phase === 'chase' && s.chaser) {
        chase += dt;
        const a = sitters[s.target];
        if (chase > 0.5) {
          const g = s.chaser.angle,
            r = R.ring + (R.path - R.ring) * Math.min(1, (chase - 0.4) * 3);
          a.pos.lerp(pos.set(px(g, r), 0, pz(g, r)), damp(22, dt));
          a.turnTo(Math.atan2(-Math.sin(g), -Math.cos(g)), dt, 14);
          a.walk(0.12);
          a.lookAt = walker.joint('head', v3());
        }
      }
      if (s.phase === 'end' && s.result === 'seat' && s.chaser) {
        const a = sitters[s.target];
        a.play('groan', { fade: 0.3 });
      }
      dropT += dt;
      // sitting down, the cloth is never drawn where you could not have seen it
      const hide = s.seated !== undefined && !s.inHand && s.phase !== 'chase' && s.phase !== 'end' && s.phase !== 'ready';
      scarf.group.visible = !hide;
      // the clue to watch for has to read from across the circle
      scarf.group.scale.setScalar(s.seated === undefined ? 1 : 1.7);
      if (s.seated !== undefined && s.phase === 'end' && s.scarf) dropped = true;
      if (dropped && s.scarf && !(s.result === 'reclaim' && s.pt > 0.15)) {
        const g = seatAngle(s.scarf.on),
          R1 = R.ring + 0.52;
        scarf.pos.lerp(pos.set(px(g, R1), 0.085, pz(g, R1)), damp(14, dt));
      } else {
        walker.hand('R', hand, 0.1, 0.07);
        scarf.pos.lerp(hand, damp(40, dt));
      }
      scarf.vel.set(0, 0, 0);
      you.visible = s.seated !== undefined && s.phase !== 'chase' && s.phase !== 'end';
      if (you.visible) you.position.set(px(0, R.ring), 0.016, pz(0, R.ring));
      pick.visible = s.phase === 'walk' && s.hint >= 0 && s.seated === undefined;
      if (pick.visible) {
        const g = seatAngle(s.hint),
          R1 = R.ring + 0.52;
        pick.position.set(px(g, R1), 0.015, pz(g, R1));
        pick.scale.setScalar(s.eligible ? 1 : 0.6);
        (pick.material as THREE.MeshBasicMaterial).opacity = s.eligible ? 0.95 : 0.35;
      }
      seat.visible = s.phase === 'chase';
      if (seat.visible) {
        const g = seatAngle(s.target);
        seat.position.set(px(g, R.ring), 0.016, pz(g, R.ring));
        seat.scale.setScalar(1 + Math.sin(performance.now() * 0.008) * 0.08);
      }
      walker.lookAt = s.phase === 'walk' && s.hint >= 0 ? sitters[s.hint].joint('head', v3()) : null;
      walker.update(dt);
      sitters.forEach((a) => a.update(dt));
      scarf.update(dt, ctx.world.wind);
    },
    shot(portrait): Shot {
      const sit = sim.snapshot().seated !== undefined;
      if (sit)
        return portrait
          ? { at: v3(0, 0.3, 0), yaw: Math.PI / 2, pitch: 0.72, w: 6.9, h: 6.2, fov: 38 }
          : { at: v3(0, 0.4, 0), yaw: Math.PI / 2, pitch: 0.56, w: 7.2, h: 4.9, fov: 36 };
      return portrait
        ? { at: v3(0, 0.3, 0), yaw: -0.2, pitch: 0.82, w: 6.9, h: 6.2, fov: 38 }
        : { at: v3(0, 0.35, 0), yaw: -0.25, pitch: 0.66, w: 7.2, h: 5.1, fov: 34 };
    },
    dispose() {
      acts.forEach((a) => a.dispose());
      scarf.dispose();
      [...fills, ...lines, pick, seat, you, ring].forEach(disposeTree);
    },
  } satisfies GameView;
};
