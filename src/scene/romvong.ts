import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { audio } from '@/audio/engine';
import { type AvatarId, isGirl } from '@/games/core/types';
import { useHome } from '@/store/home';
import { beatsAt, feet, freeSlot, hands, NPCS, npcSlot, REACH, spotAt, TABLE } from '@/village/romvong';
import type { Walker } from '@/village/walk';
import type { Actor } from './actor';
import { P, type Pose } from './pose';
import { type CastId, EVERYONE, v3 } from './view';

/** One dancer's whole body at this beat. `k` blends it in from whatever the body was doing. */
export function romvongPose(p: Pose, slot: number, b: number, k: number) {
  const to = (i: number, ...v: number[]) => v.forEach((q, j) => (p[i + j] += (q - p[i + j]) * k)),
    f = feet(slot, b),
    h = hands(b),
    beat = b - Math.floor(b),
    // the weight sinks into every step and sways to the foot that carries it
    sink = 0.045 + 0.022 * Math.sin(Math.min(1, beat * 1.25) * Math.PI),
    sway = h * 0.03,
    // fingers open and close with the music
    curl = Math.sin(beat * Math.PI) * 0.5;
  to(P.hip, sway, -sink, 0);
  to(P.hipR, 2, 5 + h * 5, -h * 2.5);
  to(P.sp, 1, 7 + h * 5, h * 5);
  to(P.hd, 3, 7 - h * 3, -h * 6);
  for (const [o, q] of [
    [P.lf, f.l],
    [P.rf, f.r],
  ] as const)
    to(o, q.x, q.y, q.z, q.yaw, q.heel);
  to(P.lk, 10);
  to(P.rk, 10);
  for (const s of [1, -1] as const) {
    // u is 1 for a hand before the face, 0 for the one that waits by the waist
    const u = (1 + h * s) / 2,
      L = s > 0;
    to(L ? P.lh : P.rh, s * (0.28 + 0.06 * u), 1.03 + 0.34 * u, 0.27 + 0.1 * Math.sin(u * Math.PI) + 0.03 * u);
    to(L ? P.le : P.re, s * 1, -0.55 + 0.1 * u, -0.25);
    const wx = s * (0.5 - 0.25 * u),
      wy = -0.25 + u * (1.15 - curl * 0.4),
      wz = 0.8 - 0.45 * u;
    to(L ? P.lhf : P.rhf, wx, wy, wz);
    // palm down by the waist, turned to the front when raised
    to(L ? P.lhp : P.rhp, s * 0.1 * (1 - u), -0.85 + 0.75 * u, 0.25 + 0.7 * u);
    p[L ? P.lw : P.rw] = Math.max(p[L ? P.lw : P.rw], k);
    to(L ? P.lc : P.rc, 0.02 + 0.16 * curl * (1 - u));
  }
}

/* ---- the table ---- */
const col = (g: THREE.BufferGeometry, c: string, c2?: string) => {
  let q = g.index ? g.toNonIndexed() : g;
  q = q.clone();
  for (const n of Object.keys(q.attributes)) if (n !== 'position' && n !== 'normal') q.deleteAttribute(n);
  const A = new THREE.Color(c),
    B = new THREE.Color(c2 ?? c),
    at = q.getAttribute('position'),
    out = new Float32Array(at.count * 3),
    box = new THREE.Box3().setFromBufferAttribute(at as THREE.BufferAttribute),
    t = new THREE.Color();
  for (let i = 0; i < at.count; i++) {
    t.lerpColors(A, B, (at.getY(i) - box.min.y) / Math.max(1e-4, box.max.y - box.min.y));
    out.set([t.r, t.g, t.b], i * 3);
  }
  q.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return q;
};
type Fruit = () => THREE.BufferGeometry[];
const ball = (r: number, sy: number, a: string, b = a, w = 12, h = 8) =>
  col(new THREE.SphereGeometry(r, w, h).scale(1, sy, 1).translate(0, r * sy, 0), a, b);
const stalk = (y: number, r = 0.006, len = 0.035) =>
  col(new THREE.CylinderGeometry(r * 0.7, r, len, 5).translate(0, y + len / 2, 0), '#5a4323');
const FRUIT: Record<string, Fruit> = {
  melon: () => {
    const g = ball(0.155, 0.9, '#1f5c2b', '#2f7d38', 18, 12),
      c = g.getAttribute('color'),
      p = g.getAttribute('position');
    // stripes, decided per face so they stay crisp
    for (let i = 0; i < p.count; i += 3) {
      const a = Math.atan2(p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2), p.getX(i) + p.getX(i + 1) + p.getX(i + 2));
      if (Math.floor(((a + Math.PI) / (Math.PI * 2)) * 18) % 2) for (let j = 0; j < 3; j++) c.setXYZ(i + j, 0.3, 0.5, 0.13);
    }
    return [g, stalk(0.275)];
  },
  pine: () => {
    const body = ball(0.088, 1.45, '#b5701c', '#e0a52c', 10, 9),
      out = [body];
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + j * 0.5;
        out.push(
          col(
            new THREE.ConeGeometry(0.016, 0.15 - j * 0.02, 4)
              .translate(0, 0.07, 0)
              .rotateX(0.75 - j * 0.28)
              .rotateY(a)
              .translate(0, 0.245 + j * 0.012, 0),
            '#3c7a2e',
            '#7fae45',
          ),
        );
      }
    return out;
  },
  coconut: () => [ball(0.115, 1.08, '#4f8f31', '#86b84a', 12, 9), stalk(0.24, 0.018, 0.03)],
  dragon: () => {
    const out = [ball(0.088, 1.25, '#c8255e', '#e2487c', 12, 9)];
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4,
        y = 0.05 + (i / 9) * 0.15;
      out.push(
        col(
          new THREE.ConeGeometry(0.018, 0.075, 4)
            .translate(0, 0.03, 0)
            .rotateX(0.9)
            .rotateY(a)
            .translate(Math.sin(a) * 0.07, y, Math.cos(a) * 0.07),
          '#d8436f',
          '#9cc24f',
        ),
      );
    }
    return out;
  },
  mango: () => [
    col(new THREE.SphereGeometry(0.075, 12, 8).scale(0.85, 0.95, 1.3).translate(0, 0.07, 0), '#e88d1e', '#f6c437'),
    stalk(0.135),
  ],
  orange: () => [ball(0.07, 0.95, '#ef7d15', '#f59a2c'), stalk(0.13, 0.008, 0.012)],
  apple: () => [ball(0.064, 0.95, '#b71f2a', '#de3d37'), stalk(0.115)],
  mangosteen: () => [
    ball(0.056, 0.95, '#3c1430', '#5d2246'),
    col(new THREE.CylinderGeometry(0.03, 0.034, 0.012, 6).translate(0, 0.108, 0), '#6f9a3c'),
  ],
  banana: () =>
    Array.from({ length: 5 }, (_, i) =>
      col(
        new THREE.TorusGeometry(0.15, 0.021, 6, 7, 1.5)
          .rotateZ(0.9)
          .translate(-0.1, -0.05, 0)
          .rotateY((i - 2) * 0.24)
          .translate(0, 0.02, (i - 2) * 0.022),
        '#c9a21f',
        '#f5d443',
      ),
    ),
  lotus: () =>
    [0, 1, 2].flatMap((j) =>
      Array.from({ length: 8 }, (_, i) =>
        col(
          new THREE.SphereGeometry(0.05, 6, 5)
            .scale(0.5, 1.4, 0.22)
            .translate(0, 0.065, 0)
            .rotateX(1.05 - j * 0.36)
            .rotateY((i / 8) * Math.PI * 2 + j * 0.4),
          '#f8dbe4',
          '#e0608f',
        ),
      ),
    ),
};
/** A round table laid for the New Year, with fruit built up like a cake: five trays, each smaller than the one below. */
export function fruitTable(light: boolean) {
  const g: THREE.BufferGeometry[] = [],
    add = (q: THREE.BufferGeometry, x = 0, y = 0, z = 0, yaw = 0, s = 1) =>
      g.push(q.scale(s, s, s).rotateY(yaw).translate(x, y, z)),
    put = (f: string, x: number, y: number, z: number, yaw = 0, s = 1) => FRUIT[f]().forEach((q) => add(q, x, y, z, yaw, s)),
    gold = '#d9a531',
    // cloth down to the ground with soft folds
    cloth = new THREE.CylinderGeometry(0.9, 0.98, 0.74, light ? 40 : 72, 1, true).translate(0, 0.38, 0),
    p = cloth.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0.5) continue;
    const a = Math.atan2(p.getZ(i), p.getX(i)),
      k = 1 + Math.sin(a * 18) * 0.035;
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
  }
  cloth.computeVertexNormals();
  add(col(cloth, '#8f1d22', '#c93a33'));
  add(col(new THREE.CylinderGeometry(0.985, 0.985, 0.05, 48).translate(0, 0.045, 0), gold));
  add(col(new THREE.CylinderGeometry(0.92, 0.92, 0.045, 48).translate(0, 0.76, 0), gold, '#f0cf72'));
  add(col(new THREE.CylinderGeometry(0.89, 0.89, 0.012, 48).translate(0, 0.79, 0), '#fbf4e4'));
  const tiers: [number, [string, number, number][]][] = [
    // height of the tray, then fruit: kind, how many, distance from the middle
    [
      0.8,
      [
        ['melon', 9, 0.6],
        ['pine', 9, 0.42],
      ],
    ],
    [
      1.12,
      [
        ['coconut', 8, 0.44],
        ['dragon', 8, 0.3],
      ],
    ],
    [
      1.42,
      [
        ['mango', 11, 0.345],
        ['orange', 8, 0.235],
      ],
    ],
    [
      1.66,
      [
        ['apple', 10, 0.245],
        ['mangosteen', 7, 0.15],
      ],
    ],
    [1.87, [['orange', 7, 0.15]]],
  ];
  const wide = [0.8, 0.58, 0.44, 0.33, 0.235];
  tiers.forEach(([y, rows], i) => {
    const R = wide[i];
    if (i) {
      // what the tray stands on, and the tray
      const low = tiers[i - 1][0];
      add(col(new THREE.CylinderGeometry(R * 0.34, R * 0.4, y - low, 16).translate(0, (y + low) / 2, 0), '#b9802a', gold));
      add(col(new THREE.CylinderGeometry(R, R * 0.9, 0.03, 40).translate(0, y - 0.016, 0), '#b9802a', '#f2d27a'));
      // jasmine hung along its edge
      const n = Math.round(R * (light ? 34 : 56));
      for (let q = 0; q < n; q++) {
        const a = (q / n) * Math.PI * 2,
          sag = Math.abs(Math.sin(a * 4)) * 0.045;
        add(
          col(new THREE.IcosahedronGeometry(0.017, 0), '#fffbee', '#f6edcf'),
          Math.cos(a) * (R + 0.005),
          y - 0.02 - sag,
          Math.sin(a) * (R + 0.005),
        );
      }
    }
    rows.forEach(([f, n, r], j) => {
      for (let q = 0; q < n; q++) {
        const a = ((q + j * 0.5) / n) * Math.PI * 2 + i * 0.3;
        put(f, Math.cos(a) * r, y + 0.002 + (j ? 0.03 : 0), Math.sin(a) * r, -a + q * 1.3, 0.96 + ((q * 7) % 5) * 0.02);
      }
    });
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.35;
    put('banana', Math.cos(a) * 0.76, 0.84, Math.sin(a) * 0.76, -a, 0.9);
    put('lotus', Math.cos(a + 0.78) * 0.79, 0.79, Math.sin(a + 0.78) * 0.79, a, 0.95);
  }
  put('pine', 0, 1.93, 0, 0, 1.35);
  const geo = mergeGeometries(g)!;
  g.forEach((q) => q.dispose());
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.04 }));
  m.castShadow = m.receiveShadow = true;
  m.position.set(TABLE.x, 0, TABLE.z);
  m.name = 'fruit-table';
  return m;
}

/** The dance around it: villagers who never stop, and you, whenever you like. */
export class Romvong {
  readonly root = new THREE.Group();
  /** my place in the circle, -1 when I am only watching */ slot = -1;
  private k = 0;
  /** how far the circle turned me since the last picture */ turned = 0;
  private from = v3();
  private npcs: { id: CastId; actor: Actor; slot: number; owed: number }[] = [];
  private token = 0;
  private half = 0;
  constructor(private make: (id: CastId) => Promise<Actor>) {}
  build(light: boolean) {
    this.root.add(fruitTable(light));
  }
  /** Girls and boys in turn, everyone who is not needed elsewhere on the green. */
  async cast(me: AvatarId, host: CastId) {
    const t = ++this.token,
      left = EVERYONE.filter((e) => e !== me && e !== host),
      girls = left.filter(isGirl),
      boys = left.filter((e) => !isGirl(e)),
      who = Array.from({ length: NPCS }, (_, i) => (i % 2 ? (boys.shift() ?? girls.shift()) : (girls.shift() ?? boys.shift()))!);
    await Promise.all(
      who.map(async (id, i) => {
        if (this.npcs[i]?.id === id) return;
        const a = await this.make(id);
        if (t !== this.token) return a.dispose();
        this.npcs[i]?.actor.dispose();
        this.npcs[i] = { id, actor: a, slot: npcSlot(i), owed: 0 };
        a.mood = i % 3 ? 'grin' : 'laugh';
        a.idle(0);
        a.show('none');
        this.root.add(a.group);
      }),
    );
  }
  get on() {
    return this.slot >= 0;
  }
  join(w: Walker, a: Actor, taken: (s: number) => boolean) {
    const s = freeSlot(w.x, w.z, beatsAt(Date.now()), taken);
    if (s < 0) return;
    this.slot = s;
    this.k = 0;
    this.from.set(w.x, 0, w.z);
    w.goal = null;
    a.mood = 'laugh';
  }
  leave(a: Actor) {
    this.slot = -1;
    a.mood = 'grin';
    a.modify = null;
    a.idle(0.25);
  }
  /** Keeps me in my place. Returns false when I am not dancing. */
  me(dt: number, w: Walker, a: Actor) {
    this.turned = 0;
    if (!this.on) return false;
    const b = beatsAt(Date.now()),
      p = spotAt(this.slot, b),
      near = this.k >= 1 || Math.hypot(p.x - this.from.x, p.z - this.from.z) < 0.25;
    this.k = Math.min(1, this.k + dt / (near ? 0.3 : 0.9));
    const k = this.k * this.k * (3 - 2 * this.k),
      x = this.from.x + (p.x - this.from.x) * k,
      z = this.from.z + (p.z - this.from.z) * k;
    a.pos.set(x, 0, z);
    if (this.k < 1) {
      a.walk(0.14);
      a.turnTo(p.yaw, dt, 9);
      a.modify = null;
    } else {
      if (a.modify) this.turned = Math.atan2(Math.sin(p.yaw - a.yaw), Math.cos(p.yaw - a.yaw));
      a.yaw = p.yaw;
      a.play('idle', { fade: 0.25 });
      a.modify = (q) => romvongPose(q, this.slot, beatsAt(Date.now()), 1);
    }
    w.place(x, z, a.yaw);
    return true;
  }
  /** Someone else who joined in, on their own phone. */
  other(a: Actor, slot: number) {
    const b = beatsAt(Date.now()),
      p = spotAt(slot, b);
    a.pos.set(p.x, 0, p.z);
    a.yaw = p.yaw;
    a.play('idle', { fade: 0.25 });
    a.modify = (q) => romvongPose(q, slot, b, 1);
  }
  /** `dress` picks the body for the distance. `offer` is false while something else needs the red button. */
  update(dt: number, w: Walker, offer: boolean, dress: (a: Actor, id: CastId, x: number, z: number) => 'close' | 'far' | 'none') {
    const d = Math.hypot(w.x - TABLE.x, w.z - TABLE.z),
      seen = d < 52,
      b = beatsAt(Date.now());
    for (const n of this.npcs) {
      if (!n) continue;
      const p = spotAt(n.slot, b);
      if (!seen) {
        n.actor.show('none');
        continue;
      }
      n.actor.pos.set(p.x, 0, p.z);
      n.actor.yaw = p.yaw;
      const k = dress(n.actor, n.id, p.x, p.z);
      n.owed += dt;
      if (k === 'none' || n.owed < (d > 20 ? 0.045 : 0)) continue;
      n.actor.modify = (q) => romvongPose(q, n.slot, b, 1);
      n.actor.update(n.owed);
      n.owed = 0;
    }
    // the band plays for as far as you would hear it
    const h = Math.floor(b * 2 + 0.24);
    if (h !== this.half) {
      this.half = h;
      if (d < 26) audio.romvong(h, Math.max(0, (h / 2 - b) * (60 / 104)), Math.min(1, 1.15 - d / 24) ** 1.6);
    }
    const s = useHome.getState(),
      say = this.on ? 'on' : offer && d < REACH && w.y < 0.5 ? 'can' : null;
    if (s.dance !== say) useHome.setState({ dance: say });
  }
  dispose() {
    this.token++;
    this.npcs.forEach((n) => n?.actor.dispose());
    this.npcs = [];
  }
}
