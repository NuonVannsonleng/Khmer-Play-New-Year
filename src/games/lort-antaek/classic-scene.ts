import type * as THREE from 'three';
import type { Actor } from '@/scene/actor';
import { P } from '@/scene/pose';
import { groundRing } from '@/scene/props';
import { type GameView, type Shot, type ViewFactory, castList, damp, disposeTree, v3 } from '@/scene/view';
import { wrapAngle } from '../core/rng';
import { type LortClassicSim, nearGap } from './classic';
import { RULES as R, gapAngle } from './rules';

/** The seated ring, seen over the jumper's shoulder. */
export const classicView: ViewFactory<LortClassicSim> = async (ctx, sim) => {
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
    who = -1;
  const arms = Array<number>(8).fill(R.rest),
    goals = Array.from({ length: 8 }, () => ({
      L: { pos: v3(), weight: 1, fingers: v3(1, 0, 0.1) },
      R: { pos: v3(), weight: 1, fingers: v3(-1, 0, 0.1) },
    })),
    gate = groundRing(0.3, 0.38, '#fff3dc', 0.95),
    you = groundRing(0.42, 0.5, '#c83e37', 0.95),
    blob = groundRing(0, 0.17, '#3a1b10', 0.4);
  root.add(gate, you, blob);
  const pt = (a: number, r: number, h: number, o: THREE.Vector3) => o.set(Math.sin(a) * r, h, Math.cos(a) * r),
    midR = R.ring * Math.cos(Math.PI / 8);
  const setup = (j: number) => {
    who = j;
    const w = ctx.cfg.players[j].avatar;
    runner = acts.get(w)!;
    runner.modify = null;
    runner.goals.L = runner.goals.R = null;
    ring = ids.filter((i) => i !== w).map((i) => acts.get(i)!);
    ring.forEach((a, i) => {
      const g = (i / 8) * Math.PI * 2;
      a.teleport(Math.sin(g) * R.ring, Math.cos(g) * R.ring, g + Math.PI).play('link', { fade: 0 });
      a.mood = i % 2 ? 'grin' : 'smirk';
      a.goals.L = goals[i].L;
      a.goals.R = goals[i].R;
      a.modify = (q) => {
        // lifting comes from the shoulders; tired arms pull them down
        const up = Math.max(arms[i], arms[(i + 7) % 8]) - R.rest,
          s = sim.snapshot(),
          worn = Math.max(s.tired[i], s.tired[(i + 7) % 8]) > 0 ? 1 : 0;
        q[P.lcl] += up * 30 - worn * 5;
        q[P.rcl] += up * 30 - worn * 5;
        q[P.sp] += worn * 6 - up * 8;
      };
    });
    const s = sim.snapshot();
    pt(s.a, s.r, 0, t);
    runner.teleport(t.x, t.z, s.a + Math.PI).play('ready', { fade: 0 });
    yaw = s.a;
  };
  const t = v3(),
    look = v3(),
    at = v3(0, 0.6, 0);
  let yaw = 0,
    air = false;
  const p0 = { a: 0, r: 0, y: 0 },
    p1 = { a: 0, r: 0, y: 0 };
  const sync = () => {
    const s = sim.snapshot();
    p1.a = s.a;
    p1.r = s.r;
    p1.y = s.y;
  };
  setup(sim.snapshot().jumper);
  sync();
  Object.assign(p0, p1);
  /** is the person looking at this screen part of the ring? */
  const guarding = () => {
    const s = sim.snapshot();
    return sim.cfg.live ? s.jumper !== sim.viewer : s.guard;
  };
  return {
    tick() {
      Object.assign(p0, p1);
      sync();
      if (Math.abs(p1.a - p0.a) > 0.4 || Math.abs(p1.r - p0.r) > 0.4) Object.assign(p0, p1);
    },
    events(ev) {
      for (const e of ev) {
        if (e.type === 'crouch') {
          runner.play('jumpCrouch', { fade: 0.08, restart: true });
          runner.mood = 'focus';
        } else if (e.type === 'jump') {
          air = true;
          runner.play('jumpAir', { fade: 0.07, restart: true });
          runner.mood = 'focus';
          ctx.world.puff(runner.pos.x, runner.pos.z, 5, 0.9);
        } else if (e.type === 'tell') ring[e.i!].mood = ring[(e.i! + 1) % 8].mood = 'focus';
        else if (e.type === 'raise') ring.forEach((a) => (a.mood = 'focus'));
        else if (e.type === 'clear') {
          air = false;
          runner.play('land', { fade: 0.05, restart: true, then: 'cheer' });
          runner.mood = 'laugh';
          ring.forEach((a, i) => (a.mood = i % 3 ? 'laugh' : 'oh'));
          ctx.world.puff(runner.pos.x, runner.pos.z, 6, 1);
          ctx.world.celebrate(runner.pos.x, 1.7, runner.pos.z);
        } else if (e.type === 'touch') {
          air = false;
          runner.play('trip', { fade: 0.05, restart: true, then: 'laugh' });
          runner.mood = 'oh';
          ring.forEach((a) => (a.mood = 'laugh'));
        } else if (e.type === 'matchEnd') {
          const w = sim.outcome()?.winners.includes(sim.snapshot().jumper);
          runner.play(w ? 'cheer' : 'clapLoop', { fade: 0.3 });
          runner.mood = w ? 'laugh' : 'grin';
        }
      }
    },
    update(dt, alpha) {
      const s = sim.snapshot(),
        ringSide = guarding();
      if (s.jumper !== who) {
        setup(s.jumper);
        sync();
        Object.assign(p0, p1);
        air = false;
      }
      const a = p0.a + wrapAngle(p1.a - p0.a) * alpha,
        r = p0.r + (p1.r - p0.r) * alpha,
        y = p0.y + (p1.y - p0.y) * alpha;
      pt(a, r, y, runner.pos);
      const moving = s.phase === 'roam' && Math.abs(s.spin) > 0.25,
        out = s.phase === 'out';
      runner.strafe = moving;
      runner.turnTo(out ? a : a + Math.PI, dt, 14);
      if (!sim.done && !air) {
        if (moving || out) runner.walk(0.14);
        else if (s.phase === 'ready' || s.phase === 'roam') {
          if (runner.current !== 'ready' && !(runner.current === 'jumpCrouch' && runner.time < 0.2))
            runner.play('ready', { fade: 0.16 });
          runner.mood = 'smirk';
        }
      }
      s.arms.forEach((h, g) => (arms[g] += (h - arms[g]) * damp(45, dt)));
      ring.forEach((q, i) => {
        for (const [g, k, sx] of [
          [goals[i].L, (i + 7) % 8, 1],
          [goals[i].R, i, -1],
        ] as const) {
          pt(gapAngle(k), midR, arms[k], t);
          q.toLocal(t, g.pos);
          g.pos.x -= sx * 0.075;
        }
        q.lookAt = look;
        q.update(dt);
      });
      const g = s.phase === 'air' ? s.gap : nearGap(s.a),
        open = s.arms[g] < R.rest + 0.05;
      gate.visible = !ringSide && (s.phase === 'roam' || s.phase === 'air');
      pt(gapAngle(g), midR, 0.016, gate.position);
      (gate.material as THREE.MeshBasicMaterial).color.set(open ? '#f3c862' : '#c83e37');
      gate.scale.setScalar(open ? 1.12 : 0.9);
      const me = ringSide ? ring[0].pos : runner.pos;
      you.visible = !sim.done && s.phase !== 'in' && s.phase !== 'air';
      you.position.set(me.x, 0.0155, me.z);
      blob.visible = y > 0.02;
      blob.position.set(runner.pos.x, 0.0125, runner.pos.z);
      runner.lookAt = s.phase === 'roam' || s.phase === 'air' ? pt(gapAngle(g), midR, 0.45, v3()) : null;
      runner.update(dt);
      runner.joint('head', look);
      // the ring's own side is filmed from across, so the jumper always faces the camera while you guard
      const want = ringSide ? a + Math.PI * 0.82 : a + 0.22;
      yaw += wrapAngle(want - yaw) * damp(ringSide ? 1.8 : 3.2, dt);
      at.lerp(t.set(runner.pos.x * 0.34, 0.62, runner.pos.z * 0.34), damp(4, dt));
    },
    shot(portrait): Shot {
      return {
        at: at.clone(),
        yaw,
        pitch: portrait ? 0.56 : 0.44,
        w: portrait ? 4.3 : 5.4,
        h: portrait ? 4.6 : 3.5,
        fov: 36,
        ease: 8,
      };
    },
    dispose() {
      acts.forEach((a) => a.dispose());
      [gate, you, blob].forEach(disposeTree);
    },
  } satisfies GameView;
};
