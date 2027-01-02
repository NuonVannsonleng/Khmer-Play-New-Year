import { isGirl } from '@/games/core/types';
import type { Actor } from '@/scene/actor';
import { Reach } from '@/scene/festkit';
import { groundRing } from '@/scene/props';
import { type CastId, damp, EVERYONE, type GameView, type Shot, v3, type ViewFactory } from '@/scene/view';
import type { PongSim } from './classic';

const at2 = (a: number, r: number): [number, number] => [Math.sin(a) * r, Math.cos(a) * r];
/** People keep their own face. Each friend beside them is a boy for a girl and a girl for a boy, while there are any. */
function cast(sim: PongSim): CastId[] {
  const P = sim.cfg.players,
    out = P.map((p) => p.avatar as CastId),
    used = new Map<string, number>();
  out.forEach((id) => used.set(id, 9));
  const pick = (girl: boolean) => {
    const l = EVERYONE.filter((e) => isGirl(e) === girl).sort((a, b) => (used.get(a) ?? 0) - (used.get(b) ?? 0))[0];
    used.set(l, (used.get(l) ?? 0) + 1);
    return l;
  };
  for (const { who } of sim.snapshot().couples)
    for (const k of [0, 1]) if (!out[who[k]]) out[who[k]] = pick(out[who[1 - k]] ? !isGirl(out[who[1 - k]]) : k === 0);
  return out;
}
export const createView: ViewFactory<PongSim> = async (ctx, sim) => {
  const root = ctx.root,
    acts = await Promise.all(cast(sim).map((id, i) => ctx.actor(id, i < 2 && sim.bodies < 16)));
  acts.forEach((a) => {
    root.add(a.group);
    a.mood = 'grin';
  });
  const reach = acts.map((a) => new Reach(a)),
    R = sim.ring,
    marks = sim.snapshot().chases.map((_, k) => {
      const gap = groundRing(0.5, 0.6, '#ffd24a', 0.9),
        meet = groundRing(0.4, 0.48, '#fff3dc', 0.6),
        aim = groundRing(0.46, 0.55, '#fff3dc', 0.95);
      root.add(gap, meet, aim);
      return { gap, meet, aim, r: sim.lane(k), spin: [0, 0], from: 0 };
    }),
    you = groundRing(0.3, 0.37, '#ffd24a', 0.95);
  root.add(you, groundRing(R - 0.03, R + 0.03, '#f6ead8', 0.4, 110));
  const cheer = acts.map(() => 0);
  let first = true;
  const hold = (i: number, j: number, dt: number, on: boolean) => {
    // joined hands hang between two people side by side
    const l = acts[i],
      r = acts[j],
      A = reach[i],
      B = reach[j];
    if (on && l.pos.distanceTo(r.pos) < 1.15) {
      const mid = l.pos.clone().lerp(r.pos, 0.5).setY(0.82),
        a = l.toLocal(r.pos, v3()).x > 0 ? 'L' : 'R',
        b = r.toLocal(l.pos, v3()).x > 0 ? 'L' : 'R';
      A.world(a, mid, 1, dt);
      B.world(b, mid, 1, dt);
      A[a === 'L' ? 'R' : 'L'].weight *= Math.exp(-9 * dt);
      B[b === 'L' ? 'R' : 'L'].weight *= Math.exp(-9 * dt);
    } else {
      A.rest(dt);
      B.rest(dt);
    }
  };
  const go = (a: Actor, x: number, z: number, yaw: number, dt: number, rate: number) => {
    const d = Math.hypot(x - a.pos.x, z - a.pos.z);
    if (first) a.teleport(x, z, yaw);
    a.pos.x += (x - a.pos.x) * damp(rate, dt);
    a.pos.z += (z - a.pos.z) * damp(rate, dt);
    a.turnTo(yaw, dt, 12);
    return d;
  };
  const stand = (c: number, place: number, dt: number, rate = 6) => {
    const g = sim.angle(place),
      s = sim.snapshot();
    s.couples[c].who.forEach((i, n) => {
      const a = acts[i],
        [x, z] = at2(g + ((n ? 1 : -1) * 0.34) / R, R),
        d = go(a, x, z, g + Math.PI, dt, rate);
      if (d > 0.3) a.walk();
      else if (cheer[i] <= 0 && a.current !== 'idle') a.idle(0.3);
    });
  };
  return {
    events(ev) {
      const s = sim.snapshot();
      for (const e of ev) {
        const ch = s.chases[e.i ?? 0],
          team = (k: 0 | 1) => s.couples[ch.side[k].couple]?.who.map((i) => acts[i]) ?? [];
        if (e.type === 'touch') {
          team(0).forEach((a) => (a.mood = 'laugh'));
          team(1).forEach((a) => (a.mood = 'oh'));
          const [x, z] = at2(ch.a, R);
          ctx.world.puff(x, z, 6, 1);
        } else if (e.type === 'swap') {
          [...team(0), ...team(1)].forEach((a) => (a.mood = 'laugh'));
          const [x, z] = at2(ch.a + (ch.side[0].run / marks[e.i!].r || 0), marks[e.i!].r);
          ctx.world.puff(x, z, 8, 1);
        } else if (e.type === 'slip' || e.type === 'stumble') {
          if (e.p! < acts.length) acts[e.p!].mood = 'oh';
        } else if (e.type === 'win') {
          const w = ch.result as 0 | 1;
          s.couples[ch.side[w].couple].who.forEach((i) => {
            acts[i].play('cheer', { fade: 0.2 }).mood = 'laugh';
            cheer[i] = 1.8;
          });
          s.couples[ch.side[1 - w].couple].who.forEach((i) => {
            acts[i].play('groan', { fade: 0.2, then: 'laugh' }).mood = 'laugh';
            cheer[i] = 1.8;
          });
          const [x, z] = at2(ch.a, R);
          ctx.world.celebrate(x, 1.9, z);
        } else if (e.type === 'matchEnd')
          acts.forEach((a, i) => {
            a.play(i % 2 ? 'cheer' : 'clapLoop', { fade: 0.3 }).mood = 'laugh';
            cheer[i] = 99;
          });
      }
    },
    update(dt) {
      const s = sim.snapshot(),
        outside = new Set(s.chases.flatMap((c) => c.side.map((q) => q.couple)));
      cheer.forEach((c, i) => (cheer[i] = c - dt));
      s.chases.forEach((ch, k) => {
        const m = marks[k];
        if (ch.phase === 'run' && ch.pt < 0.1) m.spin = [0, 0];
        for (const n of [0, 1] as const) {
          const q = ch.side[n];
          if (q.couple < 0) continue;
          const who = s.couples[q.couple].who,
            dir = n ? -1 : 1;
          if (ch.phase === 'over') {
            if (q.home) stand(q.couple, ch.gap, dt, 7);
            else
              who.forEach((i, j) => {
                const [x, z] = at2(ch.a - (0.35 + j * 0.62) / m.r, m.r + 0.3);
                go(acts[i], x, z, ch.a + Math.PI, dt, 7);
              });
          } else {
            const a = ch.a + (ch.phase === 'run' ? (dir * q.run) / m.r : 0);
            // where they meet, the couples turn round each other
            m.spin[n] += ((q.swap >= 0 ? 1 : 0) - m.spin[n]) * damp(9, dt);
            const turn = m.spin[n] * 0.45;
            who.forEach((i, j) => {
              const [x, z] = j ? at2(a - (dir * (0.66 + m.spin[n] * 0.2)) / m.r, m.r + 0.06 + turn * 0.6) : at2(a, m.r - turn);
              go(acts[i], x, z, a + (dir * Math.PI) / 2 + m.spin[n] * 2.4 * dir, dt, ch.phase === 'walk' ? 7 : 15);
              acts[i].walk(0.15).lookAt = null;
            });
          }
          hold(who[0], who[1], dt, ch.phase !== 'over' && q.swap < 0);
        }
        const aim = ch.phase === 'walk' ? ch.beside : -1;
        m.aim.visible = aim >= 0 && s.couples[aim].place >= 0;
        if (m.aim.visible) {
          const [x, z] = at2(sim.angle(s.couples[aim].place), R);
          m.aim.position.set(x, 0.014, z);
        }
        m.gap.visible = ch.phase === 'run';
        m.meet.visible = ch.phase === 'run' && ch.side[0].swap === -1;
        if (ch.phase === 'run') {
          const [x, z] = at2(ch.a, R),
            // as it goes now, they will meet here
            left = Math.max(0, sim.lap(k) - ch.side[0].run - ch.side[1].run),
            [u, w] = at2(ch.a + (ch.side[0].run + left / 2) / m.r, m.r);
          m.gap.position.set(x, 0.015, z);
          m.meet.position.set(u, 0.012, w);
        }
      });
      const busy = s.chases.find((c) => c.phase === 'run') ?? s.chases[0],
        eye = acts[s.couples[busy.side[0].couple].who[0]].pos.clone().setY(1.25);
      s.couples.forEach((c, i) => {
        if (outside.has(i) || c.place < 0) return;
        stand(i, c.place, dt);
        hold(c.who[0], c.who[1], dt, true);
        c.who.forEach((p) => (acts[p].lookAt = eye));
      });
      first = false;
      acts.forEach((a) => a.update(dt));
      const me = acts[sim.eyes];
      you.visible = !ctx.demo && s.phase === 'play';
      you.position.set(me.pos.x, 0.014, me.pos.z);
    },
    shot(portrait): Shot {
      const out = marks.at(-1)!.r + 0.5;
      return portrait
        ? { at: v3(0, 0.3, 0.2), yaw: 0, pitch: 0.78, w: out * 2 + 0.5, h: out * 2, fov: 38 }
        : { at: v3(0, 0.35, 0.1), yaw: 0, pitch: 0.6, w: out * 3, h: out * 1.62, fov: 34 };
    },
    dispose() {
      acts.forEach((a) => a.dispose());
    },
  } satisfies GameView;
};
