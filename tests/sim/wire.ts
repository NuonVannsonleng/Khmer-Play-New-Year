import { createSim, isLive } from '@/games/registry';
import type { BaseSim } from '@/games/core/base';
import type { Btn, Cmd, GameEvent, GameModeId, Hud, VariantId } from '@/games/core/types';
import { NetLoop, type Packet } from '@/net/loop';
import { person } from '../person';
import { cfg } from './helpers';

/** The scripted person, giving presses instead of making them. Arcade games get a seeded masher. */
export function hands(seed: number) {
  const held: Record<string, boolean> = {},
    mem: Record<string, unknown> = { r: seed * 7919 + 1 };
  let r = seed * 31 + 7;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  return (x: BaseSim<unknown>, h: Hud, frame: number): Cmd[] => {
    const c = x.cfg,
      out: Cmd[] = [];
    if (!h.enabled) return out;
    if (h.scheme === 'perform' || h.scheme === 'vote')
      return frame % 40 === 0 ? [{ t: 'choose', i: h.scheme === 'vote' ? 1 : 0 }] : [];
    if (h.scheme === 'decree') return frame % 30 === 0 ? [{ t: 'choose', i: rnd() < 0.5 ? 0 : 1 }] : [];
    if (h.choices) return frame % 24 === 0 ? [{ t: 'choose', i: h.choices[Math.floor(rnd() * h.choices.length)] }] : [];
    if (c.variant === 'main' || c.variant === 'challenges') {
      if (rnd() < 0.25) {
        const k = (['left', 'right', 'act', 'up', 'down', 'alt'] as const)[Math.floor(rnd() * 6)];
        out.push({ t: held[k] ? 'up' : 'down', k });
        held[k] = !held[k];
      }
      if (rnd() < 0.05) out.push({ t: 'axis', x: rnd() * 2 - 1, y: rnd() * 2 - 1 });
      if (rnd() < 0.03) out.push({ t: 'drag', phase: 'end', x: rnd() * 2, y: rnd() - 0.5 });
      return out;
    }
    const o = person(mem, x.snapshot(), h, c.mode, c.variant, x.tick / 60);
    for (const [k, on] of Object.entries(o.hold))
      if (!!held[k] !== on) {
        held[k] = on;
        out.push({ t: on ? 'down' : 'up', k: k as Btn });
      }
    for (const k of o.tap) out.push({ t: 'down', k: k as Btn }, { t: 'up', k: k as Btn });
    return out;
  };
}
export interface Wire {
  /** one-way seconds */ delay: number;
  jitter: number;
  /** seconds from and to: nothing gets through, and what was sent is lost */ outage?: [number, number];
  seed?: number;
  fps?: [number, number];
  people?: number;
  /** this phone goes away after so many seconds */ leaver?: [number, number];
}
/** Phones on a pretend network. Messages arrive late, unevenly, but in order, like the real channel. */
export async function wire(mode: GameModeId, variant: VariantId, w: Wire) {
  const n = w.people ?? 2,
    seed = w.seed ?? 5,
    base = cfg(mode, Array<'human'>(n).fill('human'), { seed, variant });
  let r = seed * 97 + 3;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const all = Array.from({ length: n }, (_, i) => i);
  const phones = await Promise.all(
    all.map(async (i) => {
      const sim = (await createSim({ ...base, online: true, live: isLive(mode, variant) })) as BaseSim<unknown>;
      return {
        sim,
        net: new NetLoop(sim, i, all),
        drive: hands(seed + i * 13),
        next: 0.3 + i * 0.07,
        frame: 0,
        ev: [] as GameEvent[],
        stall: 0,
        ready: 0,
      };
    }),
  );
  /** what the room has written down of whoever leaves */
  const diary: Packet = { n: 0, head: 0, c: [] };
  let away = -1;
  const mail: { at: number; from: number; to: number; k: Packet; gone?: boolean }[] = [],
    last = new Map<string, number>();
  let t = 0,
    out = false;
  for (; t < 900 && !phones.every((p) => p.net.me === away || p.net.final); t += 1 / 480) {
    const dead = !!w.outage && t > w.outage[0] && t < w.outage[1];
    if (out && !dead)
      for (const a of phones) a.net.resend(Math.min(...phones.filter((b) => b !== a).map((b) => b.net.has(a.net.me))));
    if (!out && dead) mail.length = 0;
    out = dead;
    while (mail.length && mail[0].at <= t) {
      const m = mail.shift()!,
        p = phones[m.to];
      const k = JSON.parse(JSON.stringify(m.k)) as Packet;
      if (m.gone) p.net.gone(m.from, k);
      else if (m.from === w.leaver?.[0] && away < 0) {
        const fresh = k.c.slice(diary.c.length - k.n);
        diary.c.push(...fresh);
        diary.head = Math.max(diary.head, k.head);
        p.net.receive(m.from, k);
      } else p.net.receive(m.from, k);
    }
    if (w.leaver && away < 0 && t > w.leaver[1]) {
      away = w.leaver[0];
      for (let i = mail.length - 1; i >= 0; i--) if (mail[i].from === away) mail.splice(i, 1);
      for (const o of phones)
        if (o.net.me !== away) mail.push({ at: t + w.delay, from: away, to: o.net.me, k: diary, gone: true });
      mail.sort((a, b) => a.at - b.at);
    }
    for (const p of phones) {
      if (t < p.next || p.net.me === away) continue;
      const fps = w.fps?.[p.net.me] ?? 60,
        dt = (1 / fps) * (0.8 + rnd() * 0.4);
      p.next = t + dt;
      p.frame++;
      if (p.sim.handoff?.to === p.net.me && ++p.ready > 20) {
        p.ready = 0;
        p.net.press({ t: 'ready' });
      }
      const h = p.sim.look();
      for (const c of p.drive(p.sim, h, p.frame)) p.net.press(c);
      p.ev.push(...p.net.frame(dt, true));
      p.stall = Math.max(p.stall, p.net.stalled);
      if (p.frame % 3 === 0) {
        const k = p.net.packet();
        if (!dead)
          for (const o of phones)
            if (o !== p) {
              const key = `${p.net.me}>${o.net.me}`,
                at = Math.max(last.get(key) ?? 0, t + w.delay + rnd() * w.jitter);
              last.set(key, at);
              mail.push({ at, from: p.net.me, to: o.net.me, k });
            }
        mail.sort((a, b) => a.at - b.at);
      }
    }
  }
  return { phones: phones.filter((p) => p.net.me !== away), seconds: t };
}
