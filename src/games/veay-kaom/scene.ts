import * as THREE from 'three';
import { bamboo, Bits, blindfold, clayPot, mesh, paint, Reach } from '@/scene/festkit';
import { P } from '@/scene/pose';
import { groundRing } from '@/scene/props';
import { castList, damp, disposeTree, type GameView, type Shot, v3, type ViewFactory } from '@/scene/view';
import { KAOM, type KaomSim } from './classic';

const HANG = 1.34;
export const createView: ViewFactory<KaomSim> = async (ctx, sim) => {
  const root = ctx.root,
    acts = await Promise.all(castList(ctx.cfg, 8).map((id, i) => ctx.actor(id, i < 2)));
  acts.forEach((a) => root.add(a.group));
  const two = acts.slice(0, 2),
    friends = acts.slice(2),
    rings = friends.map((_, i) => -2.3 + (i * 4.6) / (friends.length - 1));
  friends.forEach((a, i) => {
    const x = Math.sin(rings[i]) * 4.05,
      z = -Math.cos(rings[i]) * 3.5 - 0.3;
    a.teleport(x, z, Math.atan2(-x, -z)).play(i % 2 ? 'clapLoop' : 'idle', { fade: 0 });
    a.mood = 'laugh';
  });
  const frame = new THREE.Group(),
    clay = clayPot(),
    cord = mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 6), '#efe3c8');
  frame.add(
    bamboo(v3(-0.95, 0, 0), v3(-0.95, 2.5, 0), 0.045),
    bamboo(v3(0.95, 0, 0), v3(0.95, 2.5, 0), 0.045),
    bamboo(v3(-1.2, 2.36, 0), v3(1.2, 2.36, 0), 0.04),
    cord,
    clay,
  );
  cord.scale.y = 2.34 - HANG;
  cord.position.y = (2.34 + HANG) / 2;
  clay.position.y = HANG;
  root.add(frame, groundRing(KAOM.field + 0.3, KAOM.field + 0.35, '#f6ead8', 0.4, 110));
  const band = blindfold(),
    club = mesh(new THREE.CylinderGeometry(0.024, 0.016, 1.05, 12).translate(0, 0.44, 0), '#a9854a'),
    reach = two.map((a) => new Reach(a)),
    shards = new Bits(46, new THREE.TetrahedronGeometry(0.06, 0), paint('#b5623a'), 1.5),
    powder = new Bits(
      90,
      new THREE.SphereGeometry(0.035, 7, 5),
      new THREE.MeshBasicMaterial({ color: '#fff6ea', transparent: true, opacity: 0.75 }),
      1.3,
      1.6,
    );
  root.add(band, club, shards.mesh, powder.mesh);
  let spin = 0,
    shake = 0,
    voice = -9,
    who = -1,
    over = false;
  const L = v3(),
    R = v3(),
    head = v3(),
    up = v3(0, 1, 0);
  return {
    events(ev) {
      for (const e of ev) {
        if (e.type === 'spin') {
          spin = 2.5;
          over = false;
          who = e.p!;
        } else if (e.type === 'swing') {
          shake = 0;
        } else if (e.type === 'whiff') two[sim.snapshot().player].mood = 'oh';
        else if (e.type === 'smash') {
          const at = v3(e.x!, HANG - 0.18, e.z!);
          shards.burst(at, 34, v3(0, 0.8, 0), 4.2);
          powder.burst(at, 80, v3(0, 0.5, 0), 3);
          ctx.world.celebrate(e.x!, 2, e.z!);
        } else if (e.type === 'voice') voice = e.i!;
        else if (e.type === 'win' || e.type === 'lose') {
          over = true;
          const a = two[e.p!];
          a.play(e.type === 'win' ? 'cheer' : 'sheepish', { fade: 0.25, then: e.type === 'win' ? undefined : 'laugh' });
          a.mood = 'laugh';
          friends.forEach((f, i) =>
            f.play(e.type === 'win' ? 'cheer' : 'laugh', { fade: 0.2, then: i % 2 ? 'clapLoop' : 'idle' }),
          );
        }
      }
    },
    update(dt, _a, t) {
      const s = sim.snapshot();
      if (who < 0) {
        who = s.player;
        spin = s.phase === 'spin' ? 2.5 - s.pt : 0;
      }
      frame.position.set(s.pot.x, 0, s.pot.z);
      clay.visible = !s.pot.broken;
      shake *= Math.exp(-2 * dt);
      clay.rotation.z = Math.sin(t * 1.3) * 0.03 + Math.sin(t * 14) * shake;
      two.forEach((a, i) => {
        const me = i === s.player;
        if (!me) {
          // the other person waits with the friends
          const x = -3.2,
            z = 2.3,
            d = Math.hypot(x - a.pos.x, z - a.pos.z);
          if (d > 3.5) a.teleport(x, z, 2.2).idle(0);
          else if (d > 0.1) {
            a.pos.x += ((x - a.pos.x) / d) * Math.min(d, 1.8 * dt);
            a.pos.z += ((z - a.pos.z) / d) * Math.min(d, 1.8 * dt);
            a.face2(x, z, dt);
            a.walk();
          } else {
            a.face2(0, 0, dt, 5);
            if (a.current === 'walk') a.play('clapLoop', { fade: 0.25 });
          }
          a.modify = null;
          reach[i].rest(dt);
          a.lookAt = two[s.player].pos.clone().setY(1.2);
          a.update(dt);
          return;
        }
        a.pos.x += (s.x - a.pos.x) * damp(18, dt);
        a.pos.z += (s.z - a.pos.z) * damp(18, dt);
        spin = Math.max(0, spin - dt);
        if (spin > 0.1) {
          // three turns, slowing to a stop where the match says you face
          const u = spin / 2.5;
          a.yaw = s.yaw + u * u * Math.PI * 6;
          a.walk(0.2);
        } else a.turnTo(s.yaw, dt, 18);
        if (!over && spin <= 0.1) {
          if (s.moving > 0.12) a.walk(0.2);
          else if (a.current === 'walk') a.play('ready', { fade: 0.25 });
        }
        if (over) {
          a.modify = null;
          reach[i].rest(dt);
        } else {
          // both hands on the stick: feel about in front, lift, and come down hard
          const q = s.phase === 'swing' ? s.pt : 9,
            lift = q < 0.18 ? q / 0.18 : q < 0.3 ? 1 - (q - 0.18) / 0.12 : 0,
            feel = Math.sin(t * 2.2) * 0.05,
            y = 1.02 + lift * 0.62 + (q >= 0.3 && q < 0.7 ? 0.08 : 0),
            z = 0.36 - lift * 0.2 + (q >= 0.3 && q < 0.7 ? 0.1 : 0);
          reach[i].to('R', -0.045 + feel, y, z, 1, dt, 30);
          reach[i].to('L', 0.045 + feel, y + 0.04, z - 0.03, 1, dt, 30);
          a.modify = (p) => {
            p[P.sp] += -lift * 12 + (q >= 0.3 && q < 0.8 ? 14 : 0);
          };
        }
        a.lookAt = null;
        a.update(dt);
        a.joint('head', head);
        band.visible = !over;
        band.position.copy(head).y += 0.098;
        band.position.x += Math.sin(a.yaw) * 0.008;
        band.position.z += Math.cos(a.yaw) * 0.008;
        band.rotation.y = a.yaw;
        a.hand('R', R, 0.05, 0.02);
        a.hand('L', L, 0.05, 0.02);
        club.position.copy(R).lerp(L, 0.5);
        const q = s.phase === 'swing' ? s.pt : 9,
          pitch = q < 0.18 ? 1.15 - (q / 0.18) * 1.5 : q < 0.3 ? -0.35 + ((q - 0.18) / 0.12) * 1.85 : q < 0.7 ? 1.5 : 1.15;
        club.quaternion.setFromUnitVectors(
          up,
          v3(Math.sin(a.yaw) * Math.sin(pitch), Math.cos(pitch), Math.cos(a.yaw) * Math.sin(pitch)),
        );
      });
      friends.forEach((f, i) => {
        f.lookAt = two[s.player].pos.clone().setY(1.3);
        if (voice >= 0 && i === voice % friends.length) {
          f.play(voice === 4 ? 'cheer' : 'point', { fade: 0.15, restart: true, then: i % 2 ? 'clapLoop' : 'idle' });
          voice = -9;
        }
        f.update(dt);
      });
      shards.update(dt);
      powder.update(dt);
    },
    shot(portrait): Shot {
      const s = sim.snapshot(),
        a = two[s.player].pos;
      return portrait
        ? { at: v3(a.x * 0.4, 1.0, 0.1), yaw: 0.05, pitch: 0.36, w: 5.2, h: 4.2, fov: 40, ease: 3 }
        : { at: v3(a.x * 0.2, 0.95, -0.1), yaw: 0.05, pitch: 0.32, w: 9, h: 3.9, fov: 34, ease: 3 };
    },
    dispose() {
      acts.forEach((a) => a.dispose());
      disposeTree(frame);
    },
  } satisfies GameView;
};
