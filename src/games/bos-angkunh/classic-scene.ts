import * as THREE from 'three';
import type { Actor } from '@/scene/actor';
import { groundRing, seedGeometry } from '@/scene/props';
import { chalk, damp, disposeTree, Dots, type GameView, type Shot, sides, v3, type ViewFactory } from '@/scene/view';
import { type BosClassicSim, type BosClassicState, CLASSIC } from './classic';
import { RULES as R } from './rules';

/** Boys on one side, girls on the other, each behind their own long row. */
export const classicView: ViewFactory<BosClassicSim> = async (ctx, sim) => {
  const root = ctx.root,
    team = await Promise.all(
      sides(ctx.cfg, ctx.demo || ctx.narrow() ? 3 : 4).map((l, t) =>
        Promise.all(l.map(async (id, i) => ctx.actor(id, i === 0 && t === 0))),
      ),
    ),
    all = team.flat(),
    /** the character of each person in the match */ who: Actor[] = ctx.cfg.players.map(
      (p, i) => team[p.team][sim.members(p.team).indexOf(i)],
    );
  all.forEach((a) => root.add(a.group));
  const n = sim.seeds,
    wide = ((n - 1) / 2) * CLASSIC.spacing;
  /** from a thrower's own view of things to the village: the second team stands turned half round */
  const flip = (t: number, x: number, z: number): [number, number] => (t ? [-x, CLASSIC.turn - z] : [x, z]);
  const spot = (t: number, i: number, of: number): [number, number, number] => {
      // friends stand beside the thrower, in one line, leaving the middle free to see past
      const left = Math.ceil(of / 2),
        k = i < left ? -1.15 - i * 0.68 : 1.85 + (i - left) * 0.68,
        [x, z] = flip(t, k, R.throwZ + 0.35);
      return [x, z, t ? 0 : Math.PI];
    },
    place = (t: number): [number, number, number] => [...flip(t, 0.12, R.throwZ), t ? 0 : Math.PI];
  team.forEach((l, t) => l.forEach((a, i) => a.teleport(...spot(t, i, l.length)).idle(0)));
  const geo = seedGeometry(R.radius, R.thick),
    mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
    mk = () => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = true;
      root.add(m);
      return m;
    },
    pool = Array.from({ length: n * 2 }, mk),
    shot = mk(),
    spare = mk();
  const mg = new THREE.SphereGeometry(0.085, 18, 10, 0, 6.283, 0, 1.57).scale(1, 0.2, 0.62),
    mm = new THREE.MeshStandardMaterial({ color: '#8a4322', roughness: 1 }),
    mounds = sim.snapshot().targets.map((q) => {
      const m = new THREE.Mesh(mg, mm),
        [x, z] = flip(q.lane, q.x, q.z);
      m.position.set(x, 0, z);
      m.receiveShadow = true;
      root.add(m);
      return m;
    });
  const lines = [0, 1].flatMap((t) => {
    const [x0, z0] = flip(t, -wide - 0.35, R.rowZ),
      [x1, z1] = flip(t, wide + 0.35, R.rowZ);
    return [chalk(x0, z0, x1, z1, 0.035)];
  });
  const dots = new Dots(9, 0.016),
    mark = groundRing(0.075, 0.1, '#f3c862', 0.95),
    you = groundRing(0.34, 0.41, '#f3c862', 0.95);
  root.add(...lines, dots.mesh, mark, you);
  const HALF = new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), Math.PI);
  type Q = { p: THREE.Vector3; q: THREE.Quaternion };
  const mkQ = (): Q => ({ p: v3(), q: new THREE.Quaternion() }),
    pv = Array.from({ length: n * 2 + 1 }, mkQ),
    cu = Array.from({ length: n * 2 + 1 }, mkQ),
    S = n * 2;
  const put = (o: Q, t: number, b: { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number }) => {
    const [x, z] = flip(t, b.x, b.z);
    o.p.set(x, b.y, z);
    o.q.set(b.qx, b.qy, b.qz, b.qw);
    if (t) o.q.premultiply(HALF);
  };
  const read = (s: BosClassicState) => {
    s.targets.forEach((q, i) => put(cu[i], q.lane, q));
    if (s.shot) put(cu[S], s.side, s.shot);
  };
  const copy = () =>
    cu.forEach((c, i) => {
      pv[i].p.copy(c.p);
      pv[i].q.copy(c.q);
    });
  read(sim.snapshot());
  copy();
  const hand = v3(),
    look = v3(0, 0.1, CLASSIC.turn / 2),
    knee = v3(),
    goal = { L: { pos: v3(), weight: 0 }, R: { pos: v3(), weight: 0 } };
  let lastShot = 0,
    flicked = false,
    impact = 0,
    thrower: Actor | null = null,
    knocker: Actor | null = null,
    hit = 9;
  /** the team this screen belongs to */
  const home = () => ctx.cfg.players[sim.cfg.online ? sim.viewer : sim.local ? sim.hud.turn : 0].team;
  const walkTo = (a: Actor, x: number, z: number, yaw: number, dt: number, pace = 2.5) => {
    const dx = x - a.pos.x,
      dz = z - a.pos.z,
      d = Math.hypot(dx, dz);
    if (d < 0.03) {
      a.turnTo(yaw, dt, 9);
      return true;
    }
    const go = Math.min(d, pace * dt);
    a.pos.x += (dx / d) * go;
    a.pos.z += (dz / d) * go;
    if (d > 0.18) {
      a.walk(0.15);
      a.turnTo(Math.atan2(dx, dz), dt, 12);
    } else a.turnTo(yaw, dt, 9);
    return false;
  };
  const losers = (s: BosClassicState) => team[1 - s.winner],
    hitAt = (s: BosClassicState) => losers(s)[Math.max(0, Math.min(s.given, s.knocks - 1)) % losers(s).length];
  return {
    tick() {
      const s = sim.snapshot();
      copy();
      read(s);
      if (s.shotId !== lastShot) {
        lastShot = s.shotId;
        pv[S].p.copy(cu[S].p);
        pv[S].q.copy(cu[S].q);
      }
    },
    events(ev) {
      const s = sim.snapshot();
      for (const e of ev) {
        const at = (r = 3, v = 0.5) => {
          const [x, z] = flip(e.i ?? 0, e.x ?? 0, e.z ?? 0);
          ctx.world.puff(x, z, r, v);
        };
        if (e.type === 'windup') {
          who[e.p!].play('flick', { fade: 0.05, restart: true, then: 'crouchAim' });
          flicked = false;
        } else if (e.type === 'launch') {
          flicked = true;
          impact = 0;
        } else if (e.type === 'knock') {
          at();
          if (!impact) impact = 1;
        } else if (e.type === 'skip') at(3, 0.45);
        else if (e.type === 'tip') {
          team[s.side].forEach((a, i) => {
            a.mood = 'laugh';
            if (a !== who[s.player] && a.current !== 'walk') a.play(i % 2 ? 'cheer' : 'clapLoop', { fade: 0.2 });
          });
          team[1 - s.side].forEach((a) => (a.mood = 'oh'));
        } else if (e.type === 'clear') {
          const [x, z] = flip(s.side, 0, R.rowZ);
          ctx.world.celebrate(x, 1, z);
        } else if (e.type === 'gather') {
          knocker = who[e.p!];
          team[s.winner].forEach((a, i) => {
            a.mood = 'laugh';
            if (a !== knocker) a.play(i % 2 ? 'cheer' : 'clapLoop', { fade: 0.3 });
          });
        } else if (e.type === 'chous') {
          hit = 0;
          hitAt({ ...s, given: s.given - 1 }).mood = 'laugh';
          ctx.world.puff(knee.x, knee.z, 2, 0.4);
        } else if (e.type === 'matchEnd') {
          const o = sim.outcome()!;
          team.forEach((l, t) =>
            l.forEach((a, i) => {
              const w = o.side === t || o.tie;
              a.modify = null;
              if (!w) return;
              a.play(i % 2 ? 'cheer' : 'fistPump', { fade: 0.35, then: 'cheer' });
              a.mood = 'laugh';
            }),
          );
          ctx.world.celebrate(0, 1.7, CLASSIC.turn / 2);
        }
      }
    },
    update(dt, alpha) {
      const s = sim.snapshot(),
        me = who[s.player],
        ending = s.winner >= 0 || sim.done,
        rolling = s.phase === 'roll' || (s.phase === 'judge' && !!s.shot);
      hit += dt;
      if (thrower !== me && !ending) {
        if (thrower) {
          thrower.modify = null;
          thrower.idle(0.3);
        }
        thrower = me;
        impact = 0;
        flicked = false;
      }
      s.targets.forEach((q, i) => {
        pool[i].position.lerpVectors(pv[i].p, cu[i].p, alpha);
        pool[i].quaternion.slerpQuaternions(pv[i].q, cu[i].q, alpha);
        mounds[i].visible = true;
      });
      if (!ending) {
        if (s.phase === 'survey' && s.pt < 0.05) impact = 0;
        team.forEach((l, t) =>
          l.forEach((a, i) => {
            if (a === me) return;
            const there = walkTo(a, ...spot(t, i, l.length), dt);
            if (there && (a.current === 'walk' || (s.phase === 'aim' && (a.current === 'cheer' || a.current === 'clapLoop'))))
              a.idle(0.3);
            if (s.phase === 'aim') a.mood = 'calm';
          }),
        );
        const [x, z, yaw] = place(s.side),
          there = walkTo(me, x, z, yaw, dt);
        if (there || s.phase === 'flick' || s.phase === 'roll') {
          if (me.current !== 'flick' && me.current !== 'crouchAim') me.play('crouchAim', { fade: 0.3 });
          me.yaw = yaw - (s.phase === 'aim' || s.phase === 'flick' ? s.yaw * 0.9 : 0);
        }
        const pull = s.phase === 'aim' ? s.power : 0;
        me.modify = (p) => {
          p[16] += pull * 0.05;
          p[17] -= pull * 0.2;
        };
        if (s.charging) me.mood = 'focus';
        look.lerp(rolling ? cu[S].p : hand.set(...flip3(flip(s.side, 0, R.rowZ), 0.1)), damp(9, dt));
      } else if (s.winner >= 0 && knocker) {
        // one winner comes over with two angkunh; the other side sits down behind its row with bent knees
        const L = losers(s),
          side = 1 - s.winner,
          target = hitAt(s);
        L.forEach((a, i) => {
          const [x, z, yaw] = flip3s(flip(side, (i - (L.length - 1) / 2) * 0.82, R.throwZ + 1), side ? 0 : Math.PI);
          if (walkTo(a, x, z, yaw, dt) && !sim.done && a.current !== 'sitLaugh')
            a.play(hit < 0.6 && a === target ? 'sitLaugh' : 'sit', { fade: 0.3 });
          if (sim.done) a.play('sitLaugh', { fade: 0.3 });
          a.modify = null;
        });
        knocker.modify = null;
        if (!sim.done) {
          const dz = side ? 1 : -1;
          const there = walkTo(knocker, target.pos.x + 0.02, target.pos.z + dz * 0.78, side ? Math.PI : 0, dt, 4.2);
          if (there && knocker.current !== 'crouchAim') knocker.play('crouchAim', { fade: 0.25 });
          target.joint('shinL', knee);
          // one angkunh on the knee, the other comes down on it
          const near = there || knocker.pos.distanceTo(target.pos) < 1.1 ? 1 : 0,
            lift = 0.3 * Math.min(1, Math.max(0, (hit - 0.09) / 0.28)),
            k = damp(14, dt);
          for (const [h, up, dx] of [
            [goal.L, 0.07, -0.05],
            [goal.R, 0.13 + lift, 0.05],
          ] as const) {
            knocker.toLocal(hand.copy(knee).add(v3(dx * dz, up, dz * 0.03)), h.pos);
            h.weight += (near - h.weight) * k;
          }
          knocker.goals.L = goal.L;
          knocker.goals.R = goal.R;
          knocker.mood = 'laugh';
        } else {
          goal.L.weight *= Math.exp(-9 * dt);
          goal.R.weight *= Math.exp(-9 * dt);
        }
        look.lerp(knee, damp(8, dt));
      }
      all.forEach((a) => {
        a.lookAt = sim.done ? null : look;
        a.update(dt);
      });
      // what the hands hold
      const knocking = s.winner >= 0;
      spare.visible = knocking && !!knocker;
      shot.visible = knocking || s.phase !== 'survey' || s.pt > 0.3;
      if (knocking && knocker) {
        knocker.hand('R', shot.position, 0.09, 0.03);
        knocker.hand('L', spare.position, 0.09, 0.03);
        shot.rotation.set(0.1, 0, 0.15);
        spare.rotation.set(-0.1, 0, -0.15);
      } else if (rolling && flicked) {
        shot.position.lerpVectors(pv[S].p, cu[S].p, alpha);
        shot.quaternion.slerpQuaternions(pv[S].q, cu[S].q, alpha);
      } else if (!rolling) {
        me.hand('R', shot.position, 0.11, 0.02);
        shot.rotation.set(0.2, 0, 0.35);
      }
      if (s.phase === 'aim' && s.charging) {
        const L = 0.5 + s.power * 0.5,
          path: number[] = [];
        for (let i = 0; i <= 8; i++) {
          const k = (i / 8) * L,
            [x, z] = flip(s.side, Math.sin(s.yaw) * k, R.throwZ - 0.5 - Math.cos(s.yaw) * k);
          path.push(x, 0.03 + 0.12 * (1 - i / 8), z);
        }
        dots.path(path);
      } else dots.hide();
      mark.visible = !!s.deflect && rolling;
      if (s.deflect) {
        const [x, z] = flip(s.side, s.deflect.x, s.deflect.z);
        mark.position.set(x, 0.015, z);
      }
      const mine = who[sim.cfg.online ? sim.viewer : sim.local ? sim.hud.turn : 0];
      you.visible = !ctx.demo && !sim.done && !sim.isBot(ctx.cfg.players.length > 1 && sim.local ? sim.hud.turn : 0);
      you.position.set(mine.pos.x, 0.014, mine.pos.z);
      if (impact) impact += dt;
    },
    shot(portrait): Shot {
      const s = sim.snapshot(),
        h = home(),
        turn = h ? Math.PI : 0,
        mid = CLASSIC.turn / 2;
      const put3 = (x: number, y: number, z: number) => v3(...flip3(flip(h, x, z), y));
      if (sim.done) {
        const w = sim.outcome()!.side ?? 0,
          l = team[Math.max(0, w)],
          c = l.reduce((a, b) => a.add(b.pos), v3()).divideScalar(l.length);
        return {
          at: c.setY(0.95),
          yaw: (w === 1 ? 0 : Math.PI) + 0.25,
          pitch: 0.16,
          w: Math.min(4.6, 1.2 + l.length * 0.8),
          h: 2.5,
          fov: 34,
          ease: 3,
        };
      }
      if (s.winner >= 0 && s.phase !== 'gather')
        return {
          at: v3(knee.x, 0.55, knee.z),
          yaw: (s.winner ? Math.PI : 0) + 0.95,
          pitch: 0.2,
          w: 2.3,
          h: 1.9,
          fov: 36,
          ease: 2.6,
        };
      const whole: Shot = {
        at: put3(0, 0.45, mid),
        yaw: turn + 0.34,
        pitch: 0.5,
        w: portrait ? Math.max(3.6, wide * 2 + 1.6) : Math.max(6.4, wide * 2 + 3),
        h: portrait ? 5.4 : 4.3,
        fov: 36,
        ease: 3,
      };
      if (s.winner >= 0 || s.look || (s.phase === 'survey' && s.pt < 0.8 && s.shotId === 0)) return whole;
      if (s.side !== h) return { ...whole, pitch: 0.44, h: portrait ? 5 : 3.8 };
      if (impact > 0.15 || (s.phase === 'judge' && flicked))
        return {
          at: put3(0, 0.1, R.rowZ + 0.1),
          yaw: turn + 0.32,
          pitch: 0.5,
          w: wide * 2 + 1.2,
          h: 2,
          fov: 34,
          ease: 3.2,
        };
      return { at: put3(0.05, 0.4, 0.2), yaw: turn + 0.3, pitch: 0.36, w: wide * 2 + 1.35, h: 2.5, fov: 40, ease: 4 };
    },
    dispose() {
      all.forEach((a) => a.dispose());
      [...pool, shot, spare, ...mounds].forEach((m) => m.removeFromParent());
      geo.dispose();
      mat.dispose();
      mg.dispose();
      mm.dispose();
      [dots.mesh, mark, you, ...lines].forEach(disposeTree);
    },
  } satisfies GameView;
};
const flip3 = ([x, z]: [number, number], y: number): [number, number, number] => [x, y, z],
  flip3s = ([x, z]: [number, number], yaw: number): [number, number, number] => [x, z, yaw];
