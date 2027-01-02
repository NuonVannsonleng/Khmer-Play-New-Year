import { dance, stool } from '@/scene/festkit';
import { groundRing } from '@/scene/props';
import { castList, damp, type GameView, type Shot, v3, type ViewFactory } from '@/scene/view';
import { RAM, type RamSim } from './classic';

export const createView: ViewFactory<RamSim> = async (ctx, sim) => {
  const root = ctx.root,
    acts = await Promise.all(castList(ctx.cfg, sim.dancers).map((id, i) => ctx.actor(id, i < 2 && sim.dancers < 12)));
  acts.forEach((a) => root.add(a.group));
  const stools = Array.from({ length: sim.dancers - 1 }, (_, i) => {
    const s = stool(['#c8352f', '#2f6fb3', '#2f8a57', '#e0a526'][i % 4]);
    root.add(s);
    return s;
  });
  const you = groundRing(0.3, 0.37, '#ffd24a', 0.95);
  root.add(you, groundRing(sim.ring - 0.035, sim.ring + 0.035, '#f6ead8', 0.35, 96));
  const amount = acts.map(() => 1),
    gone = acts.map(() => 0),
    fell: number[] = stools.map(() => 0);
  let t = 0;
  return {
    events(ev) {
      for (const e of ev) {
        const a = e.p !== undefined && e.p >= 0 ? acts[e.p] : null;
        if (e.type === 'seat') {
          a!.play('king', { fade: 0.16 });
          a!.mood = 'laugh';
          ctx.world.puff(a!.pos.x, a!.pos.z, 4, 0.7);
        } else if (e.type === 'slip') {
          a!.play('sheepish', { fade: 0.12 });
          a!.mood = 'oh';
        } else if (e.type === 'out') {
          a!.play('groan', { fade: 0.15, then: 'laugh' });
          a!.mood = 'sad';
        } else if (e.type === 'music' && e.flag)
          acts.forEach((q, i) => {
            if (!sim.snapshot().d[i].out) q.walk(0.25).mood = 'grin';
          });
        else if (e.type === 'win') {
          acts.forEach((q, i) => {
            q.play(i === e.p ? 'fistPump' : 'clapLoop', { fade: 0.2, then: i === e.p ? 'cheer' : undefined });
            q.mood = 'laugh';
          });
          if (a) ctx.world.celebrate(a.pos.x, 1.9, a.pos.z);
        }
      }
    },
    update(dt) {
      const s = sim.snapshot();
      t += dt;
      stools.forEach((o, i) => {
        const on = i < s.stools.length;
        fell[i] += ((on ? 1 : 0) - fell[i]) * damp(8, dt);
        o.visible = fell[i] > 0.03;
        if (on) {
          const [x, z] = sim.spot(i);
          o.position.x += (x - o.position.x) * damp(7, dt);
          o.position.z += (z - o.position.z) * damp(7, dt);
        }
        o.scale.setScalar(Math.max(0.01, fell[i]));
      });
      s.d.forEach((d, i) => {
        const a = acts[i],
          dancing = s.phase === 'dance' && !d.out;
        amount[i] += ((dancing && d.lock <= 0 ? 1 : 0) - amount[i]) * damp(9, dt);
        if (d.out) {
          // out: step aside and clap for the rest
          gone[i] = Math.min(1, gone[i] + dt * 0.7);
          const n = s.d.filter((o, k) => o.out && (o.out < d.out || (o.out === d.out && k < i))).length,
            // left and right by turns, then farther round the back
            g = (n % 2 ? 1 : -1) * (1.72 + Math.floor(n / 2) * (1.9 / sim.ring) * 0.42),
            X = Math.sin(g) * (sim.ring + 1.35),
            Z = Math.cos(g) * (sim.ring + 1.35);
          if (s.phase !== 'seated' || gone[i] > 0.6) {
            const dx = X - a.pos.x,
              dz = Z - a.pos.z,
              L = Math.hypot(dx, dz);
            if (L > 0.1) {
              const k = Math.min(L, 2 * dt) / L;
              a.pos.x += dx * k;
              a.pos.z += dz * k;
              a.pos.y = 0;
              a.turnTo(Math.atan2(dx, dz), dt);
              a.walk();
            } else {
              a.face2(0, 0, dt);
              if (a.current === 'walk') a.play('clapLoop', { fade: 0.25 });
            }
          }
        } else {
          gone[i] = 0;
          const seated = d.seat >= 0;
          a.pos.x += (d.x - a.pos.x) * damp(seated ? 16 : 30, dt);
          a.pos.z += (d.z - a.pos.z) * damp(seated ? 16 : 30, dt);
          if (seated) {
            const [x, z] = sim.spot(d.seat);
            a.turnTo(s.stools.length === 1 ? 0 : Math.atan2(x, z), dt, 14);
          } else if (s.phase === 'dance') {
            a.turnTo(d.a + Math.PI / 2, dt, 9);
            if (d.lock <= 0 && a.current !== 'walk') a.walk(0.2);
          } else if (d.go >= 0) {
            const [x, z] = sim.spot(d.go);
            a.face2(x, z, dt, 16);
            a.walk(0.08);
            a.mood = 'focus';
          } else if (a.current === 'walk') a.play('ready', { fade: 0.14 }).mood = 'oh';
          if (s.phase === 'dance') a.strafe = false;
        }
        const k = amount[i];
        a.modify = k > 0.03 ? (p) => dance(p, t + i * 0.9, k) : null;
        a.lookAt = null;
        a.update(dt);
      });
      const me = acts[sim.eyes],
        d = s.d[sim.eyes];
      you.visible = !d.out && !ctx.demo;
      you.position.set(me.pos.x, 0.014, me.pos.z);
    },
    shot(portrait): Shot {
      const k = sim.ring - RAM.ring;
      if (k > 0.1)
        return portrait
          ? { at: v3(0, 0.6, 0), yaw: 0.1, pitch: 0.75, w: 4.7 + k * 2, h: 3.4 + k * 2, fov: 38 }
          : { at: v3(0, 0.6, 0), yaw: 0.1, pitch: 0.55, w: 6.6 + k * 2.6, h: 3.3 + k * 1.8, fov: 34 };
      return portrait
        ? { at: v3(0, 0.75, 0), yaw: 0.1, pitch: 0.5, w: 4.7, h: 3.4, fov: 38 }
        : { at: v3(0, 0.72, 0), yaw: 0.1, pitch: 0.4, w: 6.6, h: 3.3, fov: 34 };
    },
    dispose() {
      acts.forEach((a) => a.dispose());
    },
  } satisfies GameView;
};
