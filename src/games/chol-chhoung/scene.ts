import type * as THREE from 'three';
import type { Actor } from '@/scene/actor';
import { P } from '@/scene/pose';
import { Chhoung, groundRing } from '@/scene/props';
import { Dots, type GameView, type Shot, type ViewFactory, castList, chalk, damp, disposeTree, v3 } from '@/scene/view';
import type { GameEvent } from '../core/types';
import { RULES as R, launch, trace } from './rules';
import type { CholClassicSim } from './classic';
import type { CholSim } from './sim';

/** Lateral shuffle: feet plant, then step, following how far the body has really moved. */
export function shuffle(a: Actor) {
  let last = 0,
    phase = 0,
    v = 0;
  return (x: number, dt: number) => {
    const d = x - last;
    last = x;
    v += ((dt > 0 ? d / dt : 0) - v) * damp(12, dt);
    phase += Math.abs(d) * 1.9;
    const k = Math.min(1, Math.abs(v) / 0.8);
    a.modify = (p) => {
      const s = Math.sin(phase * Math.PI * 2),
        c = Math.cos(phase * Math.PI * 2);
      p[P.lf] += s * 0.1 * k;
      p[P.rf] += s * 0.1 * k;
      p[P.lf + 1] += Math.max(0, c) * 0.09 * k;
      p[P.rf + 1] += Math.max(0, -c) * 0.09 * k;
      p[P.hip + 1] -= 0.03 * k;
      p[P.hipR + 2] += Math.max(-9, Math.min(9, v * 3.5));
    };
  };
}

export const createView: ViewFactory<CholSim | CholClassicSim> = async (ctx, sim) => {
  const ids = castList(ctx.cfg, 6),
    root = ctx.root;
  const [a0, a1, m0, m1, m2, m3] = await Promise.all(ids.map((id, i) => ctx.actor(id, i < 4)));
  const active = [a0, a1],
    mates = [
      [m0, m2],
      [m1, m3],
    ],
    all = [a0, a1, m0, m1, m2, m3];
  all.forEach((a) => root.add(a.group));
  const ball = new Chhoung();
  root.add(ball.group);
  const sideOf = (i: number) => (i === 0 ? 1 : -1) as 1 | -1,
    yawOf = (i: number) => (i === 0 ? Math.PI / 2 : -Math.PI / 2);
  mates.forEach((pair, s) =>
    pair.forEach((m, k) => m.teleport(-sideOf(s) * R.lineX, R.lanes[k ? 2 : 0], yawOf(s) + (k ? 0.1 : -0.1) * sideOf(s))),
  );
  active.forEach((a, i) => a.teleport(-sideOf(i) * R.court, 0, yawOf(i)).play('ready', { fade: 0 }));
  for (const x of [-R.court, R.court]) root.add(chalk(x, -2.7, x, 2.7));
  const dots = new Dots(22),
    ring = groundRing(0.17, 0.235, '#fff3dc', 0.95),
    fill = groundRing(0, 0.1, '#c83e37', 0.95),
    blob = groundRing(0, 0.13, '#3a1b10', 0.42),
    lane = groundRing(0.34, 0.42, '#f3c862', 0.95);
  root.add(dots.mesh, ring, fill, blob, lane);
  const steps = active.map(shuffle),
    mateSteps = [...mates[0], ...mates[1]].map(shuffle),
    mz = [0, 0, 0, 0],
    cz = [0, 0],
    prev = { x: 0, y: 1, z: 0 },
    cur = { x: 0, y: 1, z: 0 },
    off = v3(),
    hand = v3(),
    hand2 = v3(),
    pos = v3(),
    look = v3(0, 1.4, 0),
    tmp = v3();
  let holder = 0,
    attached = true,
    tossed = false,
    charging = false,
    carry: 'hand' | 'both' | 'free' = 'hand',
    carryT = 0;
  const goalsL = { pos: v3(), weight: 0 },
    goalsR = { pos: v3(), weight: 0 };
  const s0 = sim.snapshot();
  holder = s0.thrower;
  const settleAll = () =>
    all.forEach((a) => {
      a.mood = 'calm';
    });
  const team = (i: number) => [active[i], ...mates[i]];
  const view: GameView = {
    tick() {
      const s = sim.snapshot();
      prev.x = s.live ? s.prev.x : cur.x;
      prev.y = s.live ? s.prev.y : cur.y;
      prev.z = s.live ? s.prev.z : cur.z;
      if (s.phase === 'resolve') {
        prev.x = cur.x;
        prev.y = cur.y;
        prev.z = cur.z;
      }
      cur.x = s.ball.x;
      cur.y = s.ball.y;
      cur.z = s.ball.z;
    },
    events(ev: GameEvent[]) {
      for (const e of ev) {
        if (e.type === 'settle') {
          mates.forEach((p) => p.forEach((m) => m.play('ready', { fade: 0.4 })));
          settleAll();
        } else if (e.type === 'windup') {
          tossed = false;
          active[e.p!].mood = 'focus';
        } else if (e.type === 'launch') {
          attached = false;
          carry = 'free';
          active[e.p!].hand('R', hand);
          off.copy(hand).sub(tmp.set(e.x!, e.y!, e.z!));
          if (off.length() > 0.6) off.setLength(0.6);
          ball.vel.set(sim.snapshot().ball.vx, sim.snapshot().ball.vy, sim.snapshot().ball.vz);
          ctx.world.puff(active[e.p!].pos.x, active[e.p!].pos.z, 4, 0.7);
        } else if (e.type === 'hands') active[e.p!].play('catchReach', { fade: 0.06, restart: true });
        else if (e.type === 'bounce') ctx.world.puff(e.x!, e.z!, 5, 0.8);
        else if (e.type === 'catch') {
          attached = true;
          holder = e.p!;
          carry = 'both';
          carryT = 0;
          const c = active[holder],
            t = active[1 - holder];
          c.play('catchAbsorb', { fade: 0.05, then: 'fistPump' });
          c.mood = 'laugh';
          t.mood = 'oh';
          t.play('sheepish', { fade: 0.35 });
          mates[holder][0].play('cheer', { fade: 0.15 });
          mates[holder][1].play('clapLoop', { fade: 0.2 });
          mates[holder].forEach((m) => (m.mood = 'laugh'));
          mates[1 - holder].forEach((m) => (m.mood = 'oh'));
        } else if (e.type === 'tag') {
          const w = e.p!,
            hit = team(1 - w)[e.i!];
          hit.play('tagged', { fade: 0.04, then: 'laugh' });
          hit.mood = 'oh';
          active[w].play('fistPump', { fade: 0.3 });
          team(w).forEach((m) => (m.mood = 'laugh'));
          mates[w][0].play('cheer', { fade: 0.15 });
          mates[w][1].play('clapLoop', { fade: 0.2 });
          if (e.flag) ctx.world.celebrate(hit.pos.x, 1.6, hit.pos.z);
        } else if (e.type === 'miss') {
          const d = 1 - e.p!;
          active[d].play('missLook', { fade: 0.15 });
          active[d].mood = 'oh';
          mates[d].forEach((m) => (m.mood = 'grin'));
          active[e.p!].play('sheepish', { fade: 0.35 });
          active[e.p!].mood = 'sad';
        } else if (e.type === 'matchEnd') {
          const o = sim.outcome();
          if (o)
            [0, 1].forEach((i) =>
              team(i).forEach((a, k) => {
                const w = o.winners.includes(i);
                a.play(w ? (k === 1 ? 'clapLoop' : 'cheer') : k ? 'clapLoop' : 'sheepish', { fade: 0.25 });
                a.mood = w ? 'laugh' : 'grin';
              }),
            );
        }
      }
    },
    update(dt, alpha) {
      const s = sim.snapshot(),
        th = active[s.thrower],
        ct = active[s.catcher];
      for (const i of [0, 1]) {
        const px = cz[i];
        cz[i] += (s.catchZ[i] - cz[i]) * damp(26, dt);
        if (Math.abs(cz[i] - px) > 0.5) cz[i] = s.catchZ[i];
        active[i].pos.z = cz[i];
        steps[i](cz[i], dt);
        active[i].turnTo(
          yawOf(i) + (i === s.thrower && s.phase === 'aim' ? Math.atan2(s.aim.z * 0.6, 7) * -sideOf(i) : 0),
          dt,
          8,
        );
      }
      if (s.mateZ)
        [...mates[0], ...mates[1]].forEach((m, j) => {
          mz[j] += (s.mateZ![j] - mz[j]) * damp(24, dt);
          m.pos.z = R.lanes[j & 1 ? 2 : 0] + mz[j];
          mateSteps[j](mz[j], dt);
        });
      if (s.phase === 'intro' && s.pt < 0.1) {
        settleAll();
        mates.forEach((p) => p.forEach((m) => m.idle(0.4)));
        active.forEach((a, i) => a.play(i === s.thrower ? 'ready' : 'ready', { fade: 0.35 }));
        attached = true;
        holder = s.thrower;
        carry = 'hand';
        tossed = false;
        charging = false;
      }
      if (s.phase === 'aim') {
        if (s.charging !== charging) {
          charging = s.charging;
          if (charging) th.play(s.aim.elev > 23 ? 'tossHigh' : 'tossLow', { fade: 0.28 });
          else th.play('ready', { fade: 0.25 });
        }
        th.mood = charging ? 'focus' : 'smirk';
        ct.mood = 'focus';
      }
      if (s.phase === 'windup' || s.phase === 'lob') {
        if (!tossed && s.mateZ) {
          if (s.launchIn <= 0.465) {
            tossed = true;
            th.play('throwFull', { fade: 0.1, restart: true, at: Math.max(0, 0.465 - s.launchIn) });
          }
        } else if (!tossed && s.launchIn <= 0.1) {
          tossed = true;
          th.play('toss', { fade: 0.05, restart: true });
        } else if (!tossed) th.play('tossHigh', { fade: 0.25 });
        if (ct.current !== 'catchReach') ct.play('ready', { fade: 0.2 });
      }
      if (ct.current === 'catchReach' && ct.time > 0.5 && s.phase !== 'resolve') ct.play('ready', { fade: 0.2 });
      // the cloth: in a hand, between both palms, or in flight
      if (attached) {
        const h = active[holder];
        carryT += dt;
        if (carry === 'both') {
          h.hand('L', hand, 0.09, 0.05);
          h.hand('R', hand2, 0.09, 0.05);
          pos.copy(hand).add(hand2).multiplyScalar(0.5);
          if (carryT > 0.62) carry = 'hand';
          ball.pos.lerp(pos, damp(40, dt));
        } else {
          h.hand('R', hand, 0.1, 0.075);
          ball.pos.lerp(hand, damp(s.phase === 'windup' || s.charging ? 60 : 18, dt));
        }
        ball.vel.set(0, 0, 0);
      } else {
        off.multiplyScalar(Math.exp(-22 * dt));
        ball.pos
          .set(prev.x + (cur.x - prev.x) * alpha, prev.y + (cur.y - prev.y) * alpha, prev.z + (cur.z - prev.z) * alpha)
          .add(off);
        ball.vel.set(s.ball.vx, s.ball.vy, s.ball.vz);
      }
      // open hands travel to the cloth when it is within reach
      const reach = s.live && s.phase === 'flight' && ct.current === 'catchReach',
        eta = s.ball.vx ? (s.side * (R.court - R.handFront) - s.ball.x) / s.ball.vx : 9,
        // palms start to open a moment before it arrives, whether or not the catch is called
        ready = s.live && s.phase === 'flight' && !s.danger && eta > 0 && eta < 0.24;
      for (const [g, sx] of [
        [goalsL, 1],
        [goalsR, -1],
      ] as const) {
        if (reach || ready) {
          ct.toLocal(ball.pos, tmp);
          tmp.x = Math.max(-0.5, Math.min(0.5, tmp.x)) + sx * 0.1;
          tmp.y = Math.max(0.5, Math.min(1.95, tmp.y)) - 0.05;
          tmp.z = Math.max(0.3, Math.min(0.5, tmp.z)) - 0.06;
          g.pos.lerp(tmp, damp(20, dt));
        }
        g.weight += ((reach ? 0.85 : ready ? 0.4 : 0) - g.weight) * damp(reach ? 16 : 9, dt);
      }
      ct.goals.L = goalsL;
      ct.goals.R = goalsR;
      th.goals.L = th.goals.R = null;
      look.lerp(ball.pos, damp(14, dt));
      all.forEach((a, i) => {
        a.lookAt = a === th && s.phase === 'aim' ? tmp.set(sideOf(s.thrower) * R.court, 1.2, s.aim.z).clone() : look;
        a.wind.set(ctx.world.wind.x * 2, 0, ctx.world.wind.y * 3);
        void i;
      });
      ctx.world.wind.set(0.3, s.wind * 0.55 || 0.12);
      all.forEach((a) => a.update(dt));
      ball.update(dt, ctx.world.wind);
      const aim =
        s.phase === 'aim' && s.preview && (!sim.cfg.live || s.thrower === sim.viewer) && s.charging && s.aim.power > 0.02;
      if (aim) {
        const b = launch(s.side, s.from ?? 0, s.aim),
          lx = s.side * R.court,
          r = trace(b, s.wind, (q) => q.y <= R.ballR || (q.x - lx) * s.side >= 0);
        dots.path(r.path, (performance.now() * 0.0012) % 1);
        ring.visible = fill.visible = true;
        ring.position.set(r.b.x, 0.014, r.b.z);
        fill.position.set(r.b.x, 0.015, r.b.z);
      } else {
        dots.hide();
        ring.visible = fill.visible = false;
      }
      const warn = s.phase === 'flight' && s.landZ !== null && (sim.cfg.live ? s.catcher === sim.viewer : !sim.isBot(s.catcher));
      lane.visible = warn;
      if (warn) {
        (lane.material as THREE.MeshBasicMaterial).color.set(s.danger ? '#c83e37' : '#f3c862');
        lane.position.set(s.side * (R.court - R.handFront), 0.014, s.landZ!);
        lane.scale.setScalar(1 + Math.max(0, 0.9 - s.pt) * 0.8);
      }
      blob.visible = s.live;
      blob.position.set(ball.pos.x, 0.013, ball.pos.z);
      blob.scale.setScalar(1 + ball.pos.y * 0.25);
    },
    shot(portrait): Shot {
      const q = sim.snapshot();
      if (q.mateZ) {
        // stand behind the person holding the controls, so left is left
        // a friend watching from another phone stays on their own side
        const d = sim.cfg.live ? (sim.viewer === 1 ? 1 : -1) : sim.local && sim.hud.turn === 1 ? 1 : -1;
        return {
          at: v3(d * (portrait ? 0.9 : 1.3), portrait ? 1.25 : 0.75, 0),
          yaw: (d * Math.PI) / 2,
          pitch: portrait ? 0.36 : 0.3,
          w: portrait ? 4.1 : 6.5,
          h: portrait ? 5.4 : 4.9,
          fov: 46,
          ease: 4,
        };
      }
      return portrait
        ? { at: v3(-0.35, 1.0, 0.1), yaw: -1.08, pitch: 0.36, w: 5.9, h: 5.4, fov: 38, ease: 3 }
        : { at: v3(0, 1.0, -0.1), yaw: -0.3, pitch: 0.2, w: 9.9, h: 3.7, fov: 34, ease: 3 };
    },
    dispose() {
      all.forEach((a) => a.dispose());
      ball.dispose();
      [dots.mesh, ring, fill, blob, lane].forEach(disposeTree);
    },
  };
  return view;
};
