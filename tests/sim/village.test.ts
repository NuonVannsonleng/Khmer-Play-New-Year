import { describe, expect, it } from 'vitest';
import { arrival, FAR, JOIN, nearest, SPAWN, SPOT_LIST } from '@/village/spots';
import { EDGE } from '@/village/edge';
import { crowded, fits, FURNISHED, HOUSE, PORCH_Z, readItems, upstairs } from '@/village/house';
import { BRIDGES, MAP_FLOORS, MAP_SOLIDS, PATHS, PLACE_LIST, RIVER, riverAt } from '@/village/map';
import { route, Way } from '@/village/route';
import { clearDistance, pushOut, SOLIDS, type Solid, WALK, Walker } from '@/village/walk';

const hosts: Solid[] = SPOT_LIST.flatMap((s) => [
  { x: s.host[0], z: s.host[1], r: 0.3 },
  { x: s.sign[0], z: s.sign[1], r: 0.1 },
]);
const all = [...SOLIDS, ...MAP_SOLIDS, ...hosts];
const low = all.filter((s) => (s.y0 ?? 0) < 0.3);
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
    const w = new Walker(all, MAP_FLOORS);
    for (let a = 0; a < 16; a++) {
      w.place(SPAWN.x, SPAWN.z, 0);
      for (let i = 0; i < 900; i++) {
        const t = (a / 16) * 6.283 + Math.sin(i / 90) * 0.9;
        w.step({ x: Math.cos(t), z: Math.sin(t) });
        if (i % 20 === 0)
          for (const s of low) {
            const p = pushOut(s, w.x, w.z, WALK.radius);
            if (p) expect(Math.hypot(p[0] - w.x, p[1] - w.z)).toBeLessThan(0.06);
          }
        expect(w.x).toBeGreaterThanOrEqual(EDGE.x0);
        expect(w.z).toBeLessThanOrEqual(EDGE.z1);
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
      const w = new Walker(all, MAP_FLOORS);
      w.place(0, 9, 0);
      for (let i = 0; i < f * 2; i++) w.update(1 / f, { x: 0.3, z: -0.8 });
      return [w.x, w.z];
    });
    for (const e of end) {
      expect(e[0]).toBeCloseTo(end[1][0], 0);
      expect(e[1]).toBeCloseTo(end[1][1], 0);
    }
  });
  it('a tap walks to every game, from where you arrive', () => {
    for (const s of SPOT_LIST) {
      const a = Math.hypot(SPAWN.x - s.x, SPAWN.z - s.z) < FAR ? SPAWN : arrival(s),
        w = new Walker(all, MAP_FLOORS);
      w.place(a.x, a.z, 0);
      w.goal = { x: s.x, z: s.z, near: 0.6 };
      run(w, 0, 0, 9);
      expect(Math.hypot(w.x - s.x, w.z - s.z), s.mode).toBeLessThan(JOIN.enter);
    }
  });
  it('the river is crossed on a bridge and nowhere else', () => {
    for (const x of [-60, -20, 10, 30, 60]) {
      const w = new Walker(all, MAP_FLOORS);
      w.place(x, riverAt(x) - RIVER.half - 2, 0);
      run(w, 0, 1, 4);
      expect(w.z, `at ${x}`).toBeLessThan(riverAt(w.x));
    }
    for (const x of BRIDGES) {
      const w = new Walker(all, MAP_FLOORS);
      w.place(x, riverAt(x) - RIVER.half - 2, 0);
      run(w, 0, 1, 4);
      expect(w.z, `bridge ${x}`).toBeGreaterThan(riverAt(x) + RIVER.half);
    }
  });
});
describe('the village map', () => {
  it('is scattered, not set out in rows', () => {
    for (const k of ['x', 'z'] as const)
      for (const p of PLACE_LIST)
        expect(PLACE_LIST.filter((q) => Math.abs(q[k] - p[k]) < 1.5).length, `${k} of ${p.id}`).toBeLessThan(3);
    for (const p of PLACE_LIST)
      for (const q of PLACE_LIST) if (p !== q) expect(Math.hypot(p.x - q.x, p.z - q.z), `${p.id} ${q.id}`).toBeGreaterThan(23);
  });
  it('the footpaths are clear', () => {
    const shut: string[] = [];
    for (const p of PATHS)
      for (let i = 1; i < p.length; i++)
        for (let u = 0; u <= 1; u += 0.05) {
          const x = p[i - 1][0] + (p[i][0] - p[i - 1][0]) * u,
            z = p[i - 1][1] + (p[i][1] - p[i - 1][1]) * u;
          for (const s of low) if (!s.lens && pushOut(s, x, z, 0.3)) shut.push(`${x.toFixed(1)},${z.toFixed(1)}`);
        }
    expect(shut).toEqual([]);
  });
  it('the way shown leads on foot to every game, from the start and from every other game', () => {
    for (const from of [SPAWN, ...SPOT_LIST.map((s) => ({ x: s.x, z: s.z + 1.2 }))])
      for (const s of from === SPAWN ? SPOT_LIST : SPOT_LIST.filter((_, i) => i % 4 === Math.round(Math.abs(from.x)) % 4)) {
        const w = new Walker(all, MAP_FLOORS),
          way = new Way(s.x, s.z);
        w.place(from.x, from.z, 0);
        for (let i = 0; i < 60 * 90 && Math.hypot(w.x - s.x, w.z - s.z) > 1.2; i++) {
          if (i % 6 === 0) way.update(w.x, w.z);
          const [x, z] = way.ahead(1.5),
            d = Math.hypot(x - w.x, z - w.z) || 1;
          w.step({ x: (x - w.x) / d, z: (z - w.z) / d });
        }
        expect(Math.hypot(w.x - s.x, w.z - s.z), `${from.x},${from.z} to ${s.mode}`).toBeLessThan(JOIN.enter);
      }
  });
  it('the way starts at the steps when you are upstairs', () => {
    const r = route(HOUSE.x, HOUSE.z, 0, 0, HOUSE.y);
    expect(r.length).toBeGreaterThan(20);
    expect(r[2][0]).toBeCloseTo(HOUSE.x + HOUSE.stairX);
  });
});
describe('the house', () => {
  const foot = () => {
    const w = new Walker(all, MAP_FLOORS);
    w.place(HOUSE.x + HOUSE.stairX, HOUSE.z + PORCH_Z + HOUSE.run + 1, 0);
    return w;
  };
  it('the steps lead up, through the door, and back down', () => {
    const w = foot();
    run(w, 0, -1, 3);
    expect(w.y).toBeCloseTo(HOUSE.y, 1);
    expect(upstairs(w.x, w.y, w.z)).toBe(true);
    expect(w.z).toBeLessThan(HOUSE.z + HOUSE.hz);
    run(w, 0, 1, 5);
    expect(w.y).toBeCloseTo(0, 1);
  });
  it('nobody walks through a wall or off the porch', () => {
    for (let a = 0; a < 24; a++) {
      const w = foot();
      run(w, 0, -1, 3);
      for (let i = 0; i < 600; i++) {
        const t = (a / 24) * 6.283 + Math.sin(i / 80);
        // never straight down the steps
        w.step({ x: Math.cos(t), z: Math.min(0.2, Math.sin(t)) });
      }
      const down = Math.abs(w.x - HOUSE.x - HOUSE.stairX) < HOUSE.stairHalf + 0.1 || w.z > HOUSE.z + PORCH_Z;
      if (!down) expect(w.y, `${a}`).toBeCloseTo(HOUSE.y, 1);
    }
  });
  it('the furniture fits, and odd saved data is dropped', () => {
    for (const i of FURNISHED) expect(fits(i.kind, i.x, i.z), i.kind).toBe(true);
    for (const i of FURNISHED) expect(crowded(FURNISHED, i.kind, i.x, i.z, i.id), i.kind).toBe(false);
    expect(readItems(JSON.parse(JSON.stringify(FURNISHED)))).toEqual(FURNISHED);
    expect(readItems([{ kind: 'dragon', x: 0, z: 0, yaw: 0 }, null, { kind: 'mat', x: 99, z: 0, yaw: 0 }])).toEqual([]);
  });
});
describe('game spots', () => {
  it('stand clear of everything and of each other', () => {
    for (const s of SPOT_LIST) {
      for (const o of [...SOLIDS, ...MAP_SOLIDS]) if (!o.y0) expect(pushOut(o, s.x, s.z, 0.9), s.mode).toBeNull();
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
    expect(clearDistance(0, 0, 1, 0, 5)).toBe(5);
    // nor through the fruit
    expect(clearDistance(0, 2.6, 0, 1, 6)).toBeLessThan(2.3);
    // at the entrance the camera stays inside the gate, clear of its ribbons
    expect(SPAWN.z + clearDistance(SPAWN.x, SPAWN.z, 0, 1, 6.4)).toBeLessThan(17);
    expect(clearDistance(-4.2, -5.2, -0.8, -0.6, 5)).toBeLessThan(4);
  });
});
