import type { Actor } from '@/scene/actor';
import { Reach } from '@/scene/festkit';
import { Chhoung, groundRing } from '@/scene/props';
import { castList, damp, type GameView, type Shot, v3, type ViewFactory } from '@/scene/view';
import type { LeakRingSim } from './classic';

const at2 = (a: number, r: number): [number, number] => [Math.sin(a) * r, Math.cos(a) * r];
/** A whole ring of friends. Nobody is shown a scarf they could not have seen. */
export const ringView: ViewFactory<LeakRingSim> = async (ctx, sim) => {
  const root = ctx.root,
    acts = await Promise.all(castList(ctx.cfg, sim.bodies).map((id, i) => ctx.actor(id, i < 2 && sim.bodies < 14))),
    reach = acts.map((a) => new Reach(a)),
    R = sim.ring,
    L = sim.lane,
    scarf = new Chhoung();
  acts.forEach((a) => root.add(a.group));
  root.add(scarf.group);
  const you = groundRing(0.44, 0.52, '#ffd24a', 0.95),
    aim = groundRing(0.44, 0.52, '#fff3dc', 0.95),
    gap = groundRing(0.42, 0.52, '#ffd24a', 0.95);
  root.add(you, aim, gap, groundRing(L - 0.02, L + 0.02, '#f6ead8', 0.4, 110));
  const hand = v3(),
    spot = v3(),
    busy = acts.map(() => 0);
  let first = true,
    whip = 9;
  const go = (a: Actor, x: number, z: number, yaw: number, dt: number, rate: number) => {
    const d = Math.hypot(x - a.pos.x, z - a.pos.z);
    if (first) a.teleport(x, z, yaw);
    a.pos.x += (x - a.pos.x) * damp(rate, dt);
    a.pos.z += (z - a.pos.z) * damp(rate, dt);
    a.turnTo(yaw, dt, 12);
    return d;
  };
  const laugh = (but: number[]) =>
    acts.forEach((a, i) => {
      if (but.includes(i) || !sim.snapshot().seat.includes(i)) return;
      a.play('sitLaugh', { fade: 0.25 }).mood = 'laugh';
      busy[i] = 1.8;
    });
  /** the walker knows, and so does everybody once it is found */
  const knows = () => ctx.demo || sim.eyes === sim.snapshot().walker || sim.snapshot().phase !== 'walk';
  return {
    events(ev) {
      const s = sim.snapshot(),
        w = acts[s.walker];
      for (const e of ev) {
        if (e.type === 'hiddenDrop') {
          if (!knows()) continue;
          w.play('drop', { fade: 0.1 }).mood = 'smirk';
          busy[s.walker] = 0.42;
        } else if (e.type === 'warn' && e.p !== undefined) {
          acts[e.p].play('sitAlert', { fade: 0.15 }).mood = 'oh';
          busy[e.p] = 0.9;
        } else if (e.type === 'notice') {
          acts[e.p!].play('sitNotice', { fade: 0.1, restart: true }).mood = 'oh';
          busy[e.p!] = 0.42;
          w.mood = 'oh';
        } else if (e.type === 'beaten') {
          whip = 0;
          w.mood = 'laugh';
          acts[e.p!].mood = 'laugh';
          ctx.world.puff(w.pos.x, w.pos.z, 4, 0.8);
        } else if (e.type === 'seat') laugh([s.walker, s.chaser]);
        else if (e.type === 'reclaim') {
          whip = 0;
          laugh([s.walker, s.chaser]);
          const [x, z] = at2(s.a, L);
          ctx.world.celebrate(x, 1.5, z);
        } else if (e.type === 'matchEnd')
          acts.forEach((a, i) => i !== s.walker && i !== s.chaser && a.play('sitLaugh', { fade: 0.3 }));
      }
    },
    update(dt) {
      const s = sim.snapshot(),
        w = acts[s.walker],
        c = s.chaser >= 0 ? acts[s.chaser] : null,
        eye = w.pos.clone().setY(1.2);
      whip += dt;
      busy.forEach((b, i) => (busy[i] = b - dt));
      s.seat.forEach((i, k) => {
        if (i < 0) return;
        const a = acts[i],
          g = sim.angle(k),
          [x, z] = at2(g, R),
          d = go(a, x, z, g + Math.PI, dt, 9);
        if (d > 0.35) a.walk(0.15);
        else if (busy[i] <= 0) {
          // sitters may not look behind them: their eyes follow whoever passes in front
          const front = Math.cos(s.a - g) < 0.35;
          a.play(i === s.walker ? 'sitLaugh' : k % 3 === 1 ? 'sitChat' : 'sit', { fade: 0.35 });
          a.mood = k % 3 ? 'grin' : 'calm';
          a.lookAt = front || s.phase === 'chase' ? eye : null;
        }
        reach[i].rest(dt);
      });
      if (s.phase === 'walk' || s.phase === 'chase') {
        const [x, z] = at2(s.a, L);
        go(w, x, z, s.a + Math.PI / 2, dt, s.phase === 'walk' && s.pt < 0.6 ? 7 : 24);
        if (busy[s.walker] <= 0) w.walk(0.15);
        if (s.phase === 'walk' && !s.cloth) w.mood = 'grin';
        w.lookAt = null;
        reach[s.walker].rest(dt);
      }
      if (c && s.phase === 'chase') {
        const [x, z] = at2(s.c, L);
        if (busy[s.chaser] <= 0) {
          go(c, x, z, s.c + Math.PI / 2, dt, 18);
          c.walk(0.1);
        }
        c.lookAt = eye;
        // up, and down on their back
        const k = whip < 0.3 ? 1 - Math.abs(whip / 0.3 - 0.35) : 0.35;
        if (whip < 0.32) reach[s.chaser].world('R', spot.copy(w.pos).setY(1.02), 1, dt, 30);
        else reach[s.chaser].to('R', -0.3, 1.5 + k * 0.2, 0.15, s.hits ? 0.9 : 0.5, dt, 14);
      } else if (c && (s.phase === 'rest' || s.phase === 'end')) {
        const a = s.cloth?.a ?? s.a,
          [x, z] = at2(a - 0.2 / L, L);
        if (go(c, x, z, a + Math.PI, dt, 7) > 0.3) c.walk(0.12);
        else c.play(s.result === 'asleep' ? 'sheepish' : 'laugh', { fade: 0.25 });
        reach[s.chaser].rest(dt);
      }
      first = false;
      acts.forEach((a) => a.update(dt));
      // the scarf: in a hand, behind somebody, or not to be seen
      const holder = s.phase === 'walk' ? w : c,
        seen = s.phase !== 'walk' || !s.cloth || knows() || !sim.empty;
      scarf.group.visible = seen;
      if (s.phase === 'walk' && s.cloth && knows()) {
        const [x, z] = at2(s.cloth.a, R + 0.52);
        scarf.pos.lerp(spot.set(x, 0.085, z), damp(14, dt));
      } else if (holder) {
        holder.hand('R', hand, 0.12, 0.05);
        scarf.pos.lerp(hand, damp(45, dt));
      }
      scarf.vel.set(0, 0, 0);
      scarf.update(dt, ctx.world.wind);
      const me = acts[sim.eyes];
      you.visible = !ctx.demo && s.phase !== 'end';
      you.position.set(me.pos.x, 0.016, me.pos.z);
      aim.visible = s.phase === 'walk' && s.beside >= 0 && knows();
      if (aim.visible) {
        const [x, z] = at2(sim.angle(s.beside), R);
        aim.position.set(x, 0.015, z);
      }
      gap.visible = s.phase === 'chase';
      if (s.cloth) {
        const [x, z] = at2(s.cloth.a, R);
        gap.position.set(x, 0.016, z);
        gap.scale.setScalar(1 + Math.sin(performance.now() * 0.008) * 0.08);
      }
    },
    shot(portrait): Shot {
      return portrait
        ? { at: v3(0, 0.3, 0), yaw: 0, pitch: 0.82, w: L * 2 + 1, h: L * 2 + 0.6, fov: 38 }
        : { at: v3(0, 0.35, 0), yaw: 0, pitch: 0.66, w: L * 2.8, h: L * 1.85, fov: 34 };
    },
    dispose() {
      acts.forEach((a) => a.dispose());
      scarf.dispose();
    },
  } satisfies GameView;
};
