import { describe, expect, it } from 'vitest';
import { JOIN, nearest, SPAWN, SPOT_LIST } from '@/village/spots';
import { clearDistance, pushOut, SOLIDS, type Solid, WALK, Walker, YARD } from '@/village/walk';

const hosts: Solid[] = SPOT_LIST.flatMap((s) => [
  { x: s.host[0], z: s.host[1], r: 0.3 },
  { x: s.sign[0], z: s.sign[1], r: 0.1 },
]);
const all = [...SOLIDS, ...hosts];
const run = (w: Walker, x: number, z: number, s: number) => {
  for (let i = 0; i < s * 60; i++) w.step({ x, z });
};
describe('walking', () => {
  it('reaches full speed, stops, and never gets faster on a diagonal', () => {
    const w = new Walker([]);
    run(w, 1, 1, 1);
    expect(w.speed).toBeCloseTo(WALK.run, 1);
    run(w, 0, 0, 0.5);
    expect(w.speed).toBe(0);
  });
  it('is never inside anything solid, whichever way you push', () => {
    const w = new Walker(all);
    for (let a = 0; a < 16; a++) {
      w.place(SPAWN.x, SPAWN.z, 0);
      for (let i = 0; i < 900; i++) {
        const t = (a / 16) * 6.283 + Math.sin(i / 90) * 0.9;
        w.step({ x: Math.cos(t), z: Math.sin(t) });
        if (i % 20 === 0)
          for (const s of all) {
            const p = pushOut(s, w.x, w.z, WALK.radius);
            if (p) expect(Math.hypot(p[0] - w.x, p[1] - w.z)).toBeLessThan(0.06);
          }
        expect(w.x).toBeGreaterThanOrEqual(YARD.x0);
        expect(w.z).toBeLessThanOrEqual(YARD.z1);
      }
    }
  });
  it('jumps once per press, lands, and cannot jump again in the air', () => {
    const w = new Walker([]);
    w.jump();
    let top = 0;
    for (let i = 0; i < 20; i++) {
      w.step({ x: 0, z: 0 });
      top = Math.max(top, w.y);
    }
    w.jump();
    w.step({ x: 0, z: 0 });
    expect(w.vy).toBeLessThan(WALK.jump * 0.5);
    run(w, 0, 0, 1);
    expect(w.grounded).toBe(true);
    expect(top).toBeGreaterThan(0.6);
    expect(top).toBeLessThan(1.1);
  });
  it('moves the same at 30, 60 and 120 frames a second', () => {
    const end = [30, 60, 120].map((f) => {
      const w = new Walker(all);
      w.place(0, 9, 0);
      for (let i = 0; i < f * 2; i++) w.update(1 / f, { x: 0.3, z: -0.8 });
      return [w.x, w.z];
    });
    for (const e of end) {
      expect(e[0]).toBeCloseTo(end[1][0], 0);
      expect(e[1]).toBeCloseTo(end[1][1], 0);
    }
  });
  it('a tap walks to every game from the gate and from every other game', () => {
    const from = [SPAWN, ...SPOT_LIST];
    for (const a of from)
      for (const s of SPOT_LIST) {
        const w = new Walker(all);
        w.place(a.x, a.z, 0);
        w.goal = { x: s.x, z: s.z, near: 0.6 };
        run(w, 0, 0, 9);
        expect(Math.hypot(w.x - s.x, w.z - s.z), `${a.x},${a.z} to ${s.mode}`).toBeLessThan(JOIN.enter);
      }
  });
});
describe('game spots', () => {
  it('stand clear of everything and of each other', () => {
    for (const s of SPOT_LIST) {
      for (const o of SOLIDS) expect(pushOut(o, s.x, s.z, 0.9), s.mode).toBeNull();
      for (const o of SPOT_LIST)
        if (o !== s) expect(Math.hypot(o.x - s.x, o.z - s.z), `${s.mode} ${o.mode}`).toBeGreaterThan(JOIN.leave * 2);
    }
    expect(nearest(SPAWN.x, SPAWN.z, null)).toBeNull();
  });
  it('the card stays until you really leave', () => {
    const s = SPOT_LIST[0];
    expect(nearest(s.x + 1.6, s.z, null)).toBe(s.mode);
    expect(nearest(s.x + 1.9, s.z, s.mode)).toBe(s.mode);
    expect(nearest(s.x + 1.9, s.z, null)).toBeNull();
    expect(nearest(s.x + 2.3, s.z, s.mode)).toBeNull();
  });
  it('the camera comes closer instead of going through a house', () => {
    expect(clearDistance(0, 0, 0, 1, 5)).toBe(5);
    // at the entrance the camera stays inside the gate, clear of its ribbons
    expect(SPAWN.z + clearDistance(SPAWN.x, SPAWN.z, 0, 1, 6.4)).toBeLessThan(14.2);
    expect(clearDistance(-4.2, -5.2, -0.8, -0.6, 5)).toBeLessThan(4);
  });
});
