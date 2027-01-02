import * as THREE from 'three';
import { type GoodId, GOODS, type Slot, type Wear } from '@/shop/goods';
import type { Actor } from './actor';
import { Bits } from './festkit';
import { checks, col, join, star } from './paint';
import { v3 } from './view';

/* ---- what is sold in the shop, made in code ---- */
type G = THREE.BufferGeometry;
const ball = (r: number, w = 8, h = 6) => new THREE.SphereGeometry(r, w, h),
  rod = (r: number, len: number, n = 7) => new THREE.CylinderGeometry(r, r, len, n),
  lathe = (p: [number, number][], n = 28) =>
    new THREE.LatheGeometry(
      p.map(([x, y]) => new THREE.Vector2(x, y)),
      n,
    ),
  /** n things round a ring, each turned outward */
  round = (n: number, r: number, y: number, f: (i: number) => G, from = 0) =>
    Array.from({ length: n }, (_, i) => {
      const a = from + (i / n) * Math.PI * 2;
      return f(i)
        .rotateY(a)
        .translate(Math.sin(a) * r, y, Math.cos(a) * r);
    }),
  GOLD = '#c98a12',
  PALE = '#f0b73a';
/** A rolled krama: a ring of woven squares. */
const roll = (r: number, tube: number, c: string) => checks(new THREE.TorusGeometry(r, tube, 8, 48).rotateX(Math.PI / 2), 48, c);
/** A hanging end of a krama, seen from both sides, with a fringe. */
const end = (w: number, h: number, c: string) => {
  const front = checks(new THREE.PlaneGeometry(w, h, 6, 12), 6, c, '#fbf4ea', 1),
    back = checks(new THREE.PlaneGeometry(w, h, 6, 12).rotateY(Math.PI).translate(0, 0, -0.006), 6, c, '#fbf4ea', 1),
    fringe = Array.from({ length: 6 }, (_, i) =>
      col(new THREE.BoxGeometry(0.004, 0.022, 0.004).translate((i / 5 - 0.5) * w * 0.92, -h / 2 - 0.01, -0.003), '#fbf4ea'),
    );
  return [front, back, ...fringe].map((g) => g.translate(0, -h / 2, 0));
};
const scarf = (c: string) => [
  roll(0.088, 0.03, c).rotateX(0.3),
  roll(0.1, 0.024, c).rotateX(0.42).translate(0, -0.022, 0.004),
  col(ball(0.03).scale(1.15, 0.9, 0.9).translate(0.03, -0.055, 0.118), c),
  ...end(0.062, 0.2, c).map((g) => g.rotateX(0.1).rotateZ(0.12).translate(0.05, -0.06, 0.135)),
  ...end(0.062, 0.16, c).map((g) => g.rotateX(0.1).rotateZ(-0.14).translate(0.005, -0.06, 0.132)),
];
const jasmine = (r: number) => col(ball(r, 6, 5).scale(1, 1.25, 1), '#f3eccb', '#fffdf4');
/** Frangipani: five creamy petals with a yellow heart, facing forward. */
const champei = (s: number) => [
  ...Array.from({ length: 5 }, (_, i) =>
    col(
      ball(0.5 * s, 7, 5)
        .scale(0.62, 1, 0.16)
        .translate(0, 0.5 * s, 0)
        .rotateX(-0.25)
        .rotateZ((i / 5) * Math.PI * 2),
      '#fff8e6',
    ),
  ),
  col(ball(0.24 * s, 7, 5).translate(0, 0, 0.1 * s), '#f4b62c'),
];
const petal = (w: number, h: number, a: string, b: string) => {
  const g = ball(0.5, 8, 7).scale(w, h, 0.016);
  g.translate(0, h / 2, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const k = p.getY(i) / h;
    p.setX(i, p.getX(i) * (1 - 0.55 * Math.max(0, k - 0.55)));
    p.setZ(i, p.getZ(i) + Math.sin(k * 2.2) * 0.018);
  }
  g.computeVertexNormals();
  return col(g, a, b);
};
/** The star lantern families hang up for the New Year. */
const lantern = (r: number) => {
  const C = ['#d8343a', '#f2b92d', '#2f8f57', '#2a68b0', '#e0679a'],
    out: G[] = [];
  for (let i = 0; i < 5; i++)
    for (const s of [1, -1]) {
      const a = (i / 5) * Math.PI * 2,
        at = (q: number, k: number): [number, number] => [Math.sin(a + k) * q, Math.cos(a + k) * q],
        [x, y] = at(r, 0),
        [p, q] = at(r * 0.45, Math.PI / 5),
        [m, n] = at(r * 0.45, -Math.PI / 5),
        // each arm is a little pyramid
        g = new THREE.BufferGeometry().setAttribute(
          'position',
          new THREE.Float32BufferAttribute(
            s > 0
              ? [0, 0, r * 0.2, m, n, 0, x, y, 0, 0, 0, r * 0.2, x, y, 0, p, q, 0]
              : [0, 0, -r * 0.2, x, y, 0, m, n, 0, 0, 0, -r * 0.2, p, q, 0, x, y, 0],
            3,
          ),
        );
      g.computeVertexNormals();
      out.push(col(g, C[i]));
    }
  for (const [x, k] of [
    [-0.5, 4],
    [0.5, 3],
    [0, 0],
  ])
    out.push(
      col(rod(0.006, r * 0.75, 5).translate(x * r, -r * 1.1, 0), C[k]),
      col(new THREE.ConeGeometry(0.018, 0.05, 6).translate(x * r, -r * 1.5, 0), PALE),
    );
  return out;
};
/** A barrel drum lying on its side along x, skins at both ends. */
const drum = (r: number, len: number) => {
  const h = len / 2;
  return [
    col(
      lathe([
        [r * 0.84, -h],
        [r * 0.97, -h * 0.55],
        [r, 0],
        [r * 0.97, h * 0.55],
        [r * 0.84, h],
      ]),
      '#8f2320',
      '#b2332b',
    ),
    ...[-1, 1].flatMap((s) => [
      col(new THREE.CylinderGeometry(r * 0.8, r * 0.8, 0.012, 24).translate(0, s * h, 0), '#f1e2c2'),
      col(new THREE.TorusGeometry(r * 0.86, r * 0.07, 6, 24).rotateX(Math.PI / 2).translate(0, s * h * 0.97, 0), GOLD),
      ...round(12, r * 0.95, s * h * 0.72, () => col(ball(r * 0.055, 6, 4), PALE)),
    ]),
  ].map((g) => g.rotateZ(Math.PI / 2));
};
const WEAR: Partial<Record<GoodId, () => G[]>> = {
  'hat-krama': () => [
    roll(0.118, 0.034, '#b3262b').scale(1, 1.25, 1).rotateX(-0.16).translate(0, 0.16, 0),
    col(ball(0.034).scale(1.2, 0.9, 0.8).translate(0.085, 0.14, -0.112), '#b3262b'),
    ...end(0.055, 0.15, '#b3262b').map((g) => g.rotateY(2.5).rotateZ(0.25).translate(0.1, 0.13, -0.13)),
    ...end(0.055, 0.11, '#b3262b').map((g) => g.rotateY(2.5).rotateZ(-0.2).translate(0.075, 0.13, -0.135)),
  ],
  'hat-palm': () => {
    const shape: [number, number][] = [
      [0.292, 0.145],
      [0.285, 0.158],
      [0.21, 0.232],
      [0.13, 0.315],
      [0.06, 0.382],
      [0.0, 0.405],
    ];
    return [
      col(lathe(shape, 32), '#c79f55', '#f3e0ab'),
      // split leaf, sewn round and round
      ...[0.06, 0.13, 0.21, 0.25].map((r, i) =>
        col(
          new THREE.TorusGeometry(r, 0.0035, 4, 36).rotateX(Math.PI / 2).translate(0, [0.385, 0.318, 0.236, 0.197][i], 0),
          '#a97f3b',
        ),
      ),
      ...round(16, 0.205, 0.2405, () => col(new THREE.BoxGeometry(0.004, 0.004, 0.2).rotateX(0.79), '#b88f49')),
      col(new THREE.TorusGeometry(0.288, 0.007, 5, 40).rotateX(Math.PI / 2).translate(0, 0.149, 0), '#8f6a30'),
    ].map((g) => g.rotateX(-0.06));
  },
  'hat-jasmine': () =>
    [
      ...round(30, 0.122, 0.17, (i) => jasmine(0.0165).translate(0, i % 2 ? 0.009 : -0.009, 0)),
      ...round(30, 0.119, 0.17, (i) => col(ball(0.01, 5, 4).translate(0, i % 2 ? -0.014 : 0.014, 0), '#5f8f3e'), 0.1),
      ...[-0.55, 0, 0.55].flatMap((a) => champei(0.046).map((g) => g.rotateX(-0.25).translate(0, 0.19, 0.135).rotateY(a))),
    ].map((g) => g.rotateX(-0.1)),
  'hat-star': () =>
    [
      col(
        new THREE.TorusGeometry(0.119, 0.009, 7, 40)
          .rotateX(Math.PI / 2)
          .scale(1, 1.5, 1)
          .translate(0, 0.17, 0),
        GOLD,
      ),
      ...[-0.75, 0, 0.75].map((a, i) =>
        col(star(i === 1 ? 0.06 : 0.036, 0.014), GOLD, '#f6bd35')
          .rotateX(-0.2)
          .translate(0, i === 1 ? 0.215 : 0.195, 0.13)
          .rotateY(a),
      ),
      col(ball(0.014).translate(0, 0.21, 0.145), '#c8313a'),
    ].map((g) => g.rotateX(-0.08)),
  'hat-lotus': () =>
    [
      col(new THREE.TorusGeometry(0.118, 0.012, 7, 36).rotateX(Math.PI / 2).translate(0, 0.165, 0), '#5d8f45'),
      ...round(13, 0.123, 0.165, () => petal(0.07, 0.125, '#fbe3ea', '#e2598c').rotateX(0.42)),
      ...round(13, 0.113, 0.175, () => petal(0.06, 0.145, '#fff0f3', '#ee86ab').rotateX(0.1), 0.24),
    ].map((g) => g.rotateX(-0.06)),
  'hat-gold': () =>
    [
      col(
        lathe(
          [
            [0.121, 0.135],
            [0.128, 0.145],
            [0.122, 0.155],
            [0.122, 0.185],
            [0.13, 0.195],
            [0.12, 0.205],
            [0.116, 0.24],
            [0.122, 0.25],
            [0.098, 0.3],
            [0.103, 0.308],
            [0.072, 0.355],
            [0.076, 0.363],
            [0.046, 0.415],
            [0.049, 0.423],
            [0.018, 0.49],
            [0.02, 0.497],
            [0.0, 0.6],
          ],
          32,
        ),
        '#b87708',
        '#f2b52f',
      ),
      // a row of leaf points, taller in front
      ...round(14, 0.13, 0.2, (i) => {
        const k = 1 + 0.55 * Math.max(0, Math.cos((i / 14) * Math.PI * 2));
        return col(new THREE.ConeGeometry(0.021, 0.055 * k, 4).scale(1, 1, 0.5).translate(0, 0.027 * k, 0), GOLD, PALE);
      }),
      ...round(14, 0.124, 0.17, (i) => col(ball(0.0095, 7, 5), i % 2 ? '#c8313a' : '#2f8f6d'), 0.2),
      // rings that divide the tiers
      ...(
        [
          [0.122, 0.25],
          [0.104, 0.304],
          [0.077, 0.359],
          [0.05, 0.419],
          [0.021, 0.494],
        ] as const
      ).map(([q, y]) => col(new THREE.TorusGeometry(q, 0.006, 6, 30).rotateX(Math.PI / 2).translate(0, y, 0), '#8f5a08')),
    ].map((g) => g.rotateX(-0.08)),
  'neck-red': () => scarf('#b3262b'),
  'neck-blue': () => scarf('#274f93'),
  'neck-green': () => scarf('#2d7347'),
  'neck-jasmine': () => {
    const c = new THREE.CatmullRomCurve3(
        (
          [
            [0, 0.03, -0.085],
            [0.085, 0.0, -0.03],
            [0.1, -0.07, 0.085],
            [0.065, -0.18, 0.137],
            [0, -0.245, 0.145],
            [-0.065, -0.18, 0.137],
            [-0.1, -0.07, 0.085],
            [-0.085, 0.0, -0.03],
          ] as const
        ).map(([x, y, z]) => v3(x, y, z)),
        true,
      ),
      out: G[] = c.getSpacedPoints(54).map((p, i) => {
        const g = i % 9 === 4 ? col(ball(0.019), '#e88a1c', '#f7b53a') : jasmine(0.0145);
        return g.translate(p.x, p.y, p.z);
      });
    out.push(
      ...[0, 1, 2, 3].map((i) => jasmine(0.014).translate(0, -0.275 - i * 0.022, 0.146)),
      col(ball(0.022).translate(0, -0.365, 0.146), '#c8313a', '#e8565a'),
    );
    return out;
  },
  'back-fan': () =>
    [
      col(new THREE.CylinderGeometry(0.17, 0.17, 0.008, 30).rotateX(Math.PI / 2).translate(0, 0.14, 0), '#d8b970', '#efd9a0'),
      ...Array.from({ length: 15 }, (_, i) =>
        col(new THREE.BoxGeometry(0.004, 0.17, 0.014).translate(0, 0.085, 0).rotateZ(((i - 7) / 7) * 1.75), '#b48c48').translate(
          0,
          0.12,
          0,
        ),
      ),
      col(new THREE.TorusGeometry(0.17, 0.009, 6, 36).translate(0, 0.14, 0), '#b3262b'),
      col(rod(0.011, 0.3).translate(0, -0.14, 0), '#7a4f26'),
    ].map((g) => g.rotateZ(-0.6).translate(0.02, -0.02, 0)),
  'back-basket': () => [
    checks(new THREE.CylinderGeometry(0.135, 0.105, 0.24, 32, 12, true), 32, '#9a6c30', '#dcbc7c', 1)
      .scale(1, 1, 0.72)
      .translate(0, -0.06, -0.075),
    col(new THREE.CylinderGeometry(0.104, 0.104, 0.01, 24).scale(1, 1, 0.72).translate(0, -0.18, -0.075), '#8a5f2a'),
    col(
      new THREE.TorusGeometry(0.136, 0.011, 6, 32)
        .rotateX(Math.PI / 2)
        .scale(1, 1, 0.72)
        .translate(0, 0.06, -0.075),
      '#7d5424',
    ),
    // what you bring home from the market
    ...(
      [
        [-0.06, 0.06, -0.06, 0.05, '#e88d1e', '#f6c437'],
        [0.05, 0.065, -0.05, 0.048, '#b71f2a', '#de3d37'],
        [0.0, 0.07, -0.11, 0.05, '#4f8f31', '#86b84a'],
        [-0.01, 0.1, -0.06, 0.044, '#ef7d15', '#f59a2c'],
      ] as const
    ).map(([x, y, z, r, a, b]) => col(ball(r, 10, 8).translate(x, y, z), a, b)),
  ],
  'back-drum': () => drum(0.115, 0.3).map((g) => g.rotateZ(0.5).translate(0, -0.05, -0.1)),
  'back-star': () => [
    col(rod(0.01, 0.95).translate(0, 0.2, 0), '#a5793a', '#caa05a'),
    ...lantern(0.19).map((g) => g.translate(0, 0.72, 0.02)),
  ],
  'back-kite': () => {
    const wing = (k: number, c: string, z: number) => {
        const s = new THREE.Shape();
        s.moveTo(0, 0.24);
        s.bezierCurveTo(0.12 * k, 0.3, 0.36 * k, 0.22, 0.4 * k, 0.1);
        s.bezierCurveTo(0.33 * k, 0.05, 0.14 * k, 0.0, 0, -0.06);
        s.bezierCurveTo(-0.14 * k, 0.0, -0.33 * k, 0.05, -0.4 * k, 0.1);
        s.bezierCurveTo(-0.36 * k, 0.22, -0.12 * k, 0.3, 0, 0.24);
        return col(new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, z), c);
      },
      tail = (k: number, c: string, z: number) => {
        const s = new THREE.Shape();
        s.moveTo(0, -0.04);
        s.bezierCurveTo(0.03 * k, -0.16, 0.1 * k, -0.2, 0.2 * k, -0.2);
        s.bezierCurveTo(0.16 * k, -0.33, 0.05 * k, -0.34, 0, -0.27);
        s.bezierCurveTo(-0.05 * k, -0.34, -0.16 * k, -0.33, -0.2 * k, -0.2);
        s.bezierCurveTo(-0.1 * k, -0.2, -0.03 * k, -0.16, 0, -0.04);
        return col(new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, z), c);
      };
    return [
      wing(1, '#c8313a', 0),
      wing(0.78, '#f5cf52', -0.005).scale(1, 0.78, 1).translate(0, 0.025, 0),
      wing(0.52, '#274f93', -0.01).scale(1, 0.5, 1).translate(0, 0.055, 0),
      tail(1, '#c8313a', 0),
      tail(0.62, '#f5cf52', -0.005).scale(1, 0.8, 1).translate(0, -0.05, 0),
      col(rod(0.008, 0.62).translate(0, -0.03, 0.012), '#a5793a'),
      // the bow that hums in the wind
      col(new THREE.TorusGeometry(0.3, 0.007, 5, 22, Math.PI * 0.62).rotateZ(Math.PI * 0.19).translate(0, 0.05, 0), '#8a5f2a'),
      ...[-1, 1].map((s) =>
        col(new THREE.BoxGeometry(0.012, 0.24, 0.004).rotateZ(s * 0.12).translate(s * 0.13, -0.42, 0), '#f5cf52', '#c8313a'),
      ),
    ].map((g) => g.scale(0.92, 0.92, 1).translate(0, 0.06, 0));
  },
};
let skin: THREE.MeshStandardMaterial | null = null;
const made = new Map<GoodId, THREE.BufferGeometry>();
/** The thing itself, in the space of the bone it hangs on. Shape and colour are shared by everybody who wears one. */
export function goodMesh(id: GoodId) {
  const f = WEAR[id];
  if (!f) return null;
  let g = made.get(id);
  if (!g) made.set(id, (g = join(f())));
  skin ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05, side: THREE.DoubleSide });
  const m = new THREE.Mesh(g, skin);
  m.castShadow = m.receiveShadow = true;
  m.name = id;
  return m;
}
/** Thick or high hair needs a wider hat. */
const HEAD: Record<string, [number, number]> = {
  rith: [1.13, 0.01],
  sreypov: [1.07, 0],
  veha: [1.12, 0.005],
  vannak: [1.04, 0.01],
};
/** Hats that close over the hair need more room still. */
const OVER: Record<string, [number, number]> = {
  vannak: [1.26, 0.035],
  rith: [1.24, 0.02],
  sokha: [1.14, 0.035],
  chan: [1.12, 0.035],
  veha: [1.22, 0.02],
  sreypov: [1.1, 0.035],
};
const LONG = ['dara', 'maly'];
/** Dress someone in exactly these things. */
export function dressUp(a: Actor, wear: Wear) {
  const on = a.worn;
  a.strip(a.id === 'sokha' && wear.some((w) => GOODS[w].shelf === 'neck'));
  for (const [id, m] of on)
    if (!wear.includes(id as GoodId)) {
      m.removeFromParent();
      on.delete(id);
    }
  for (const id of wear) {
    if (on.has(id)) continue;
    const m = goodMesh(id),
      slot = GOODS[id].shelf as Slot,
      B = a.rig.bind;
    if (!m) continue;
    if (slot === 'hat') {
      const [k, up] = (id === 'hat-gold' || id === 'hat-palm' ? OVER[a.id] : HEAD[a.id]) ?? [1, 0];
      m.scale.set(k, 1, k);
      m.position.y = up;
      a.rig.bones.head.add(m);
    } else {
      // round the neck, or behind the shoulders
      m.position.copy(B.neck).sub(B.chest);
      if (slot === 'back')
        m.position.add(v3(0, -0.06, LONG.includes(a.id) ? (id === 'back-fan' || id === 'back-kite' ? -0.27 : -0.2) : -0.155));
      a.rig.bones.chest.add(m);
    }
    on.set(id, m);
  }
}

/* ---- something that follows your steps ---- */
const TRAILS: Partial<Record<GoodId, { make(): Bits; n: number; every: number; up: number; rise: number }>> = {
  'trail-petals': {
    make: () =>
      new Bits(
        110,
        new THREE.SphereGeometry(0.032, 6, 4).scale(0.7, 0.16, 1),
        new THREE.MeshStandardMaterial({ color: '#ffc4d4', roughness: 0.8, emissive: '#ff9db8', emissiveIntensity: 0.25 }),
        1.9,
        0.55,
      ),
    n: 1,
    every: 0.075,
    up: 1.25,
    rise: 0.05,
  },
  'trail-fireflies': {
    make: () =>
      new Bits(
        90,
        new THREE.SphereGeometry(0.02, 6, 5),
        new THREE.MeshBasicMaterial({ color: '#f4ff7a', toneMapped: false, transparent: true, opacity: 0.9, depthWrite: false }),
        2.1,
        -0.1,
      ),
    n: 1,
    every: 0.1,
    up: 0.7,
    rise: 0.12,
  },
  'trail-stars': {
    make: () => new Bits(110, star(0.045, 0.01), new THREE.MeshBasicMaterial({ color: '#ffd24a', toneMapped: false }), 1.3, 0.5),
    n: 1,
    every: 0.07,
    up: 0.5,
    rise: 0.35,
  },
};
export class Trails {
  readonly root = new THREE.Group();
  private bits = new Map<GoodId, Bits>();
  private owed = new Map<object, number>();
  /** Call for everyone who wears one, each frame. */
  follow(who: object, wear: Wear, at: THREE.Vector3, busy: boolean, dt: number) {
    const id = wear.find((w) => GOODS[w].shelf === 'trail'),
      T = id && TRAILS[id];
    if (!id || !T) return;
    let b = this.bits.get(id);
    if (!b) {
      this.bits.set(id, (b = T.make()));
      b.mesh.castShadow = false;
      this.root.add(b.mesh);
    }
    let t = (this.owed.get(who) ?? 0) + dt * (busy ? 1 : 0.22);
    if (t >= T.every) {
      t = 0;
      const a = Math.random() * Math.PI * 2,
        r = 0.12 + Math.random() * 0.3;
      b.burst(
        v3(at.x + Math.sin(a) * r, at.y + T.up * (0.5 + Math.random() * 0.6), at.z + Math.cos(a) * r),
        T.n,
        v3(0, T.rise, 0),
        0.35,
      );
    }
    this.owed.set(who, t);
  }
  update(dt: number) {
    for (const b of this.bits.values()) b.update(dt);
  }
  forget(who: object) {
    this.owed.delete(who);
  }
}

/* ---- for the house ---- */
const solid = (g: G[]) => {
    skin ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05, side: THREE.DoubleSide });
    const m = new THREE.Mesh(join(g), skin);
    m.castShadow = m.receiveShadow = true;
    return m;
  },
  glowing = (g: G[]) =>
    new THREE.Mesh(join(g), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide })),
  box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const HOME: Record<string, () => THREE.Object3D[]> = {
  lantern: () => [
    solid([
      col(new THREE.CylinderGeometry(0.17, 0.2, 0.04, 20).translate(0, 0.02, 0), '#6d4522'),
      col(rod(0.016, 1.5).translate(0, 0.77, 0), '#a5793a', '#caa05a'),
      col(
        rod(0.01, 0.3)
          .rotateZ(Math.PI / 2)
          .translate(0.13, 1.5, 0),
        '#a5793a',
      ),
      ...lantern(0.24).map((g) => g.translate(0.26, 1.2, 0)),
    ]),
    glowing(lantern(0.243).map((g) => g.scale(1, 1, 1.05).translate(0.26, 1.2, 0))),
  ],
  fish: () => {
    const g = new THREE.Group(),
      glass = new THREE.Mesh(
        new THREE.SphereGeometry(0.2, 24, 16, 0, Math.PI * 2, 0.62, Math.PI - 0.62),
        new THREE.MeshStandardMaterial({
          color: '#bfe6f2',
          transparent: true,
          opacity: 0.34,
          roughness: 0.05,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
    glass.position.y = 0.67;
    const koi = (x: number, y: number, z: number, yaw: number, c: string) =>
      [
        col(ball(0.03, 9, 7).scale(0.6, 0.8, 1.7), c, '#fff3e2'),
        col(
          new THREE.ConeGeometry(0.03, 0.05, 4)
            .scale(0.35, 1, 1)
            .rotateX(Math.PI / 2)
            .translate(0, 0, -0.065),
          c,
        ),
      ].map((q) => q.rotateY(yaw).translate(x, y, z));
    g.add(
      solid([
        col(new THREE.CylinderGeometry(0.27, 0.27, 0.035, 28).translate(0, 0.46, 0), '#8a5528'),
        ...round(3, 0.17, 0.22, () => col(rod(0.022, 0.45).rotateX(-0.12), '#6d4522')),
        col(new THREE.CylinderGeometry(0.1, 0.13, 0.02, 20).translate(0, 0.487, 0), '#3f7fa0'),
        col(new THREE.CylinderGeometry(0.14, 0.1, 0.03, 20).translate(0, 0.53, 0), '#d9c39a'),
        col(new THREE.TorusGeometry(0.118, 0.008, 6, 28).rotateX(Math.PI / 2).translate(0, 0.833, 0), '#d8f0f6'),
        ...koi(0.06, 0.66, 0.05, 0.7, '#ef6a1f'),
        ...koi(-0.07, 0.72, -0.02, 2.6, '#f0a51e'),
        ...koi(0.0, 0.6, -0.08, -1.3, '#d8343a'),
        ...[-0.05, 0.02, 0.07].map((x, i) =>
          col(new THREE.ConeGeometry(0.012, 0.16 + i * 0.02, 5).translate(x, 0.62, -0.05 + i * 0.03), '#2f7d4a', '#7fbf5c'),
        ),
      ]),
      glass,
    );
    return [g];
  },
  drum: () => [
    solid([
      ...drum(0.27, 0.58).map((g) => g.rotateY(Math.PI / 2).translate(0, 0.62, 0)),
      ...[-1, 1].flatMap((s) => [
        col(
          box(0.05, 0.62, 0.05, 0, 0, 0)
            .rotateZ(s * 0.5)
            .translate(s * 0.17, 0.3, 0.17),
          '#6d4522',
        ),
        col(
          box(0.05, 0.62, 0.05, 0, 0, 0)
            .rotateZ(s * 0.5)
            .translate(s * 0.17, 0.3, -0.17),
          '#6d4522',
        ),
      ]),
      col(box(0.05, 0.05, 0.5, 0.3, 0.08, 0), '#6d4522'),
      col(box(0.05, 0.05, 0.5, -0.3, 0.08, 0), '#6d4522'),
    ]),
  ],
  tv: () => [
    solid([
      col(box(0.86, 0.42, 0.42, 0, 0.27, 0), '#6d4522', '#8a5528'),
      ...[-1, 1].map((s) => col(box(0.38, 0.3, 0.012, s * 0.205, 0.27, 0.213), '#9c6632')),
      ...[-1, 1].map((s) => col(ball(0.014).translate(s * 0.05, 0.28, 0.225), PALE)),
      ...[-1, 1].flatMap((s) => [1, -1].map((z) => col(box(0.05, 0.07, 0.05, s * 0.38, 0.03, z * 0.16), '#4b2f17'))),
      col(box(0.66, 0.46, 0.36, 0, 0.72, 0), '#7b4a25', '#97602f'),
      col(box(0.47, 0.36, 0.014, -0.07, 0.72, 0.183), '#241c18'),
      col(box(0.42, 0.31, 0.014, -0.07, 0.72, 0.187), '#3a4744', '#53625e'),
      ...[0.1, 0.0].map((y) =>
        col(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 14).rotateX(Math.PI / 2).translate(0.245, 0.74 + y, 0.19), PALE),
      ),
      ...[0, 1, 2, 3].map((i) => col(box(0.1, 0.008, 0.01, 0.245, 0.58 + i * 0.022, 0.184), '#2c1d12')),
      ...[-1, 1].map((s) =>
        col(
          rod(0.005, 0.34, 5)
            .rotateZ(s * -0.5)
            .translate(s * 0.09, 1.09, 0),
          '#c9ccd0',
        ),
      ),
    ]),
    glowing([
      col(box(0.42, 0.31, 0.01, -0.07, 0.72, 0.193), '#6fc2d8', '#cfeef5'),
      col(box(0.42, 0.07, 0.01, -0.07, 0.6, 0.195), '#7fb55a'),
      col(new THREE.CircleGeometry(0.035, 16).translate(0.06, 0.81, 0.201), '#ffd75a'),
      // dancers on the evening programme
      ...[-0.17, -0.07, 0.03].flatMap((x, i) => [
        col(new THREE.ConeGeometry(0.03, 0.11, 8).translate(x, 0.665, 0.2), ['#c8313a', '#274f93', '#e88a1c'][i]),
        col(ball(0.017).translate(x, 0.735, 0.2), '#8a5538'),
        col(new THREE.BoxGeometry(0.075, 0.009, 0.006).rotateZ(i % 2 ? 0.5 : -0.5).translate(x, 0.71, 0.2), '#8a5538'),
      ]),
    ]),
  ],
};
const furniture = new Map<string, THREE.Group>();
/** Furniture that is not part of the sculpted kit. What glows comes second, like in the kit. */
export function homeMade(kind: string) {
  const f = HOME[kind];
  if (!f) return null;
  let g = furniture.get(kind);
  if (!g) {
    furniture.set(kind, (g = new THREE.Group()));
    g.add(...f());
  }
  return g.clone();
}
/** One of everything, for its picture in the shop. */
export function sample(id: GoodId): THREE.Object3D {
  if (GOODS[id].shelf === 'home') return homeMade(id.slice(5))!;
  const T = TRAILS[id];
  if (!T) return goodMesh(id)!;
  const { mesh } = T.make(),
    g = new THREE.Group();
  // a little swirl of them
  for (let i = 0; i < 9; i++) {
    const a = i * 2.1,
      m = new THREE.Mesh(mesh.geometry, mesh.material);
    m.position.set(Math.sin(a) * (0.05 + i * 0.012), i * 0.032, Math.cos(a) * 0.05);
    m.rotation.set(id === 'trail-petals' ? 1.1 + (i % 3) * 0.3 : 0, 0.3, i * 0.9);
    m.scale.setScalar(1 + (i % 4) * 0.3);
    g.add(m);
  }
  return g;
}
