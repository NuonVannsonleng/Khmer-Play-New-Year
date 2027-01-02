/** Sculpts everything that stands around the open village, one model per kind, and the house you can go into. */
import { statSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier } from 'meshoptimizer';
import { HOUSE, KIT_KINDS, PORCH_Z } from '../src/village/house';
type KitKind = (typeof KIT_KINDS)[number];
import type { Kind } from '../src/village/map';
import { type Mesh, type Rgb, append, emptyMesh, hex, mixRgb, part, recomputeNormals, sweep } from './lib/mesh';
import { type V3, add, displace, ellipsoid, mix, mul, noise3, rng, sub, norm, cross } from './lib/sdf';
import { type PrimDef, writeGlb } from './lib/glb';
import {
  ball,
  banana,
  basket,
  beam,
  bush,
  coconut,
  house,
  jar,
  jit,
  lathe,
  leafClusters,
  mangoTree,
  occluder,
  place,
  shade,
  starLantern,
  sugarPalm,
  tube,
  wood,
  xf,
} from './world';

const TAU = Math.PI * 2,
  Q = rng(77),
  dark = hex('#4b2c1c'),
  light = hex('#94633d'),
  bamboo = hex('#b08a4e'),
  gold = hex('#d9a93a'),
  goldD = hex('#b07c24'),
  cream = hex('#f3e9d2'),
  white = hex('#f6f2e8'),
  red = hex('#c83e37'),
  indigo = hex('#1f3a5f'),
  green = hex('#3f8f5a'),
  straw = hex('#d9b45c'),
  stone = hex('#a8a195'),
  strawD = hex('#b38a3c');
interface Parts {
  near?: Mesh;
  leaves?: Mesh;
  glow?: Mesh;
  /** leaf clusters, drawn as instances */ crown?: number[];
}
/** An upright box: centre of the base, full sizes. */
const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: Rgb, rough = 0.85, yaw = 0) =>
  place(beam([-w / 2, h / 2, 0], [w / 2, h / 2, 0], d, h, c, rough), xf([x, y, z], yaw));
const put = (m: Mesh, x: number, y: number, z: number, yaw = 0, s = 1) => place(m, xf([x, y, z], yaw, s));
/** A tiled gable: rows that overlap like real tiles, with a border of another colour. */
function gable(x0: number, x1: number, zc: number, half: number, yE: number, yR: number, curve: number, tile: Rgb, edge: Rgb) {
  const m = emptyMesh(),
    rows = 9,
    cols = Math.max(4, Math.round((x1 - x0) * 1.6));
  const pt = (u: number, v: number, s: number): V3 => [
    mix(x0, x1, u),
    mix(yE, yR, v) - Math.sin(v * Math.PI) * curve,
    zc + s * half * (1 - v),
  ];
  for (const s of [-1, 1]) {
    const g = emptyMesh();
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const v0 = r / rows,
          v1 = Math.min(1, (r + 1.15) / rows),
          border = r < 1 || c === 0 || c === cols - 1,
          col = jit(border ? edge : tile, 0.08),
          A = add(pt(c / cols, v0, s), [0, 0.07, 0]),
          B = add(pt((c + 1) / cols, v0, s), [0, 0.07, 0]),
          C = pt((c + 1) / cols, v1, s),
          D = pt(c / cols, v1, s),
          E = pt(c / cols, v0, s),
          F = pt((c + 1) / cols, v0, s),
          b = g.pos.length / 3;
        for (const p of [A, B, C, D, E, F]) {
          g.pos.push(...p);
          g.nor.push(0, 1, 0);
          g.col.push(...col, 0.6);
          g.uv.push(0, 0);
        }
        const T = (a: number, q: number, d: number) =>
          s > 0 ? g.idx.push(b + a, b + q, b + d) : g.idx.push(b + a, b + d, b + q);
        T(0, 1, 2);
        T(0, 2, 3);
        T(4, 5, 1);
        T(4, 1, 0);
      }
    recomputeNormals(g, false);
    append(m, g);
    // the underside, so looking up from inside shows wood
    const b = m.pos.length / 3;
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 0.5],
      [0, 0.5],
      [1, 1],
      [0, 1],
    ]) {
      m.pos.push(...sub(pt(u, v, s), [0, 0.03, 0]));
      m.nor.push(0, -1, 0);
      m.col.push(...wood, 0.9);
      m.uv.push(0, 0);
    }
    for (const [a, q, d] of [
      [0, 1, 2],
      [0, 2, 3],
      [3, 2, 4],
      [3, 4, 5],
    ])
      if (s > 0) m.idx.push(b + a, b + d, b + q);
      else m.idx.push(b + a, b + q, b + d);
  }
  append(m, beam([x0 - 0.03, yR + 0.05, zc], [x1 + 0.03, yR + 0.05, zc], 0.16, 0.14, edge, 0.5));
  return m;
}
/** The curled finial at each end of a roof ridge. */
const finial = (x: number, y: number, z: number, d: number, s: number, c: Rgb) =>
  sweep(
    [
      [x - d * 0.2 * s, y, z],
      [x + d * 0.08 * s, y + 0.06 * s, z],
      [x + d * 0.26 * s, y + 0.34 * s, z],
      [x + d * 0.18 * s, y + 0.72 * s, z],
      [x + d * 0.34 * s, y + 1.05 * s, z],
    ] as V3[],
    {
      seg: 10,
      sides: 6,
      width: (t) => 0.07 * s * (1 - t * 0.85),
      thick: (t) => 0.13 * s * (1 - t * 0.85),
      up: [0, 0, 1],
      color: c,
      rough: 0.4,
    },
  );
const pillar = (x: number, z: number, y0: number, h: number, r: number, c: Rgb, cap: Rgb) =>
  put(
    lathe(
      [
        [r * 1.5, 0],
        [r * 1.5, h * 0.04],
        [r, h * 0.07],
        [r * 0.92, h * 0.9],
        [r * 1.35, h * 0.94],
        [r * 1.35, h],
      ],
      (y) => (y < h * 0.05 || y > h * 0.9 ? cap : c),
      0.6,
      10,
    ),
    x,
    y0,
    z,
  );
/** Steps down toward the south, wide and shallow. */
const steps = (half: number, z: number, h: number, run: number, n: number, c: Rgb) => {
  const m = emptyMesh();
  for (let i = 0; i < n; i++)
    append(m, box(0, 0, z + (run * (i + 0.5)) / n, half * 2, h * (1 - (i + 0.5) / n), run / n + 0.01, jit(c, 0.04), 0.9));
  return m;
};
/** A dense crown behind the instanced leaves, so trees look full from far away with few triangles. */
function crown(canopy: { p: V3; r: number }[], seed: number): Parts {
  const near = emptyMesh();
  canopy.forEach((c, i) => {
    const r = c.r * 0.78;
    append(
      near,
      put(
        part(
          displace(ellipsoid([0, 0, 0], [r, r * 0.74, r]), (a, b, d) => noise3(a * 2.3 + i, b * 2.3, d * 2.3) * 0.22 * r),
          [-r * 1.3, -r, -r * 1.3],
          [r * 1.3, r, r * 1.3],
          r * 0.2,
          (_p, n) => mul(mixRgb(hex('#234d1c'), hex('#4f8a2c'), 0.5 + 0.5 * n[1]), 0.9) as Rgb,
          0.95,
          120,
        ),
        ...c.p,
      ),
    );
  });
  const all = leafClusters(canopy, (p) => p, seed, Q),
    out: number[] = [];
  // fewer, larger clusters than on the green
  for (let i = 0; i < all.length; i += 6 * 5) out.push(...all.slice(i, i + 4), +(all[i + 4] * 1.75).toFixed(2), all[i + 5]);
  return { near, crown: out };
}
function coco(h: number): Parts {
  const near = emptyMesh(),
    leaves = emptyMesh(),
    bend = 0.9;
  append(
    near,
    sweep(
      [
        [0, 0, 0],
        [bend * 0.15, h * 0.33, 0],
        [bend * 0.5, h * 0.7, 0],
        [bend, h, 0],
      ] as V3[],
      {
        seg: 22,
        sides: 8,
        width: (t) => 0.17 - 0.06 * t + 0.09 * Math.exp(-t * 16) + 0.01 * Math.sin(t * 90),
        thick: (t) => 0.17 - 0.06 * t + 0.09 * Math.exp(-t * 16) + 0.01 * Math.sin(t * 90),
        up: [0, 0, 1],
        color: (t) => mul(hex('#8b7a63'), 0.85 + 0.16 * Math.sin(t * 90)) as Rgb,
        rough: 0.95,
      },
    ),
  );
  const top: V3 = [bend, h, 0];
  for (let i = 0; i < 6; i++)
    append(near, coconut(add(top, [Math.cos(i) * 0.2, -0.22 - (i % 2) * 0.12, Math.sin(i) * 0.2]), 0.95));
  for (let i = 0; i < 17; i++) {
    const a = i * 2.39996,
      el = mix(1.1, -0.15, i / 16),
      L = 2.3 + Q() * 0.5,
      d: V3 = [Math.cos(a), 0, Math.sin(a)],
      side: V3 = [-d[2], 0, d[0]],
      at = (t: number): V3 =>
        add(top, add(mul(d, L * t * Math.cos(el * (1 - t * 0.6))), [0, L * (Math.sin(el) * t - 0.75 * t * t), 0])),
      c0 = jit(mixRgb(hex('#6d9a3a'), hex('#3f7a30'), i / 16), 0.1);
    const spine = emptyMesh();
    for (let k = 0; k < 7; k++) append(spine, beam(at(k / 7), at((k + 1) / 7), 0.035, 0.02, hex('#97a552'), 0.7));
    append(leaves, spine);
    for (let k = 1; k < 20; k++) {
      const t = k / 20,
        p = at(t),
        q = at(Math.min(1, t + 0.05)),
        f = norm(sub(q, p)),
        w = 0.62 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84));
      for (const s of [-1, 1]) {
        const tip = add(p, add(mul(side, s * w), add(mul(f, 0.26), [0, -0.2 * w - 0.06, 0]))),
          b = leaves.pos.length / 3,
          n = norm(cross(sub(tip, p), f)),
          up: V3 = n[1] < 0 ? mul(n, -1) : n;
        for (const [v, k2] of [
          [p, 0.8],
          [add(p, mul(f, 0.1)), 0.9],
          [tip, 1.15],
        ] as [V3, number][]) {
          leaves.pos.push(...v);
          leaves.nor.push(...up);
          leaves.col.push(...(mul(c0, k2) as Rgb), 0.6);
          leaves.uv.push(0, 0);
        }
        leaves.idx.push(b, b + 1, b + 2);
      }
    }
  }
  return { near, leaves };
}
function vihara(): Mesh {
  const m = emptyMesh(),
    F = 0.8,
    tile = hex('#d9772e'),
    edge = hex('#2f7a4a');
  append(m, box(0, 0, 0, 12.6, F * 0.62, 8.6, hex('#d8cdb8'), 0.9));
  append(m, box(0, F * 0.62, 0, 12.3, F * 0.38, 8.3, white, 0.9));
  append(m, box(0, F * 0.52, 0, 12.75, 0.1, 8.75, gold, 0.45));
  append(m, steps(1.7, 4.2, F, 1.5, 5, white));
  // the steps' guardians: a naga on each side
  for (const s of [-1, 1]) {
    append(
      m,
      sweep(
        [
          [s * 1.95, F + 0.3, 4.1],
          [s * 1.95, F + 0.1, 4.6],
          [s * 1.95, 0.35, 5.6],
          [s * 1.95, 0.4, 6.0],
          [s * 1.95, 1.0, 6.15],
          [s * 1.95, 1.35, 6.3],
        ] as V3[],
        {
          seg: 18,
          sides: 8,
          width: (t) => 0.13 + 0.03 * Math.sin(t * 40),
          thick: () => 0.13,
          up: [0, 0, 1],
          color: (t) => (Math.sin(t * 40) > 0.6 ? gold : green),
          rough: 0.5,
        },
      ),
    );
    for (let k = -2; k <= 2; k++)
      append(
        m,
        sweep(
          [
            [s * 1.95, 1.2, 6.25],
            [s * 1.95 + k * 0.14, 1.55, 6.3],
            [s * 1.95 + k * 0.2, 1.75 + 0.1 * (2 - Math.abs(k)), 6.45],
          ] as V3[],
          {
            seg: 6,
            sides: 6,
            width: (t) => 0.09 * (1 - t * 0.5),
            thick: (t) => 0.07 * (1 - t * 0.5),
            up: [0, 0, 1],
            color: gold,
            rough: 0.45,
          },
        ),
      );
  }
  append(m, box(0, F, -0.5, 9.4, 3.1, 5.8, cream, 0.9));
  append(m, box(0, F, -0.5, 9.6, 0.3, 6, gold, 0.5));
  append(m, box(0, F + 2.9, -0.5, 9.6, 0.22, 6, gold, 0.5));
  for (const x of [-5.6, -2.8, 0, 2.8, 5.6]) for (const z of [-3.6, 3.6]) append(m, pillar(x, z, F, 3.1, 0.17, cream, gold));
  // door and windows with pointed golden frames
  const frame = (x: number, w: number, h: number) => {
    const z = 2.42;
    append(m, box(x, F, z, w + 0.34, h + 0.16, 0.08, gold, 0.45));
    append(m, box(x, F + 0.02, z + 0.05, w, h, 0.06, hex('#7a2420'), 0.6));
    for (const s of [-1, 1]) append(m, box(x + (s * w) / 4, F + 0.15, z + 0.09, w * 0.36, h - 0.3, 0.03, goldD, 0.45));
    for (let k = 0; k < 4; k++)
      append(m, box(x, F + h + 0.16 + k * 0.16, z + 0.02, (w + 0.5) * (1 - k * 0.26), 0.17, 0.1, k % 2 ? goldD : gold, 0.45));
  };
  frame(0, 1.3, 2.05);
  for (const x of [-3.1, 3.1]) frame(x, 0.8, 1.45);
  // three tiers of roof, each shorter and higher, gold at every edge
  append(m, gable(-6.7, 6.7, 0, 4.9, 3.75, 5.0, 0.12, tile, edge));
  append(m, gable(-5.5, 5.5, -0.1, 3.4, 4.75, 7.1, 0.26, tile, edge));
  append(m, gable(-3.9, 3.9, -0.1, 2.5, 5.7, 8.1, 0.24, tile, edge));
  for (const [x, y, s] of [
    [6.7, 5.05, 1],
    [5.5, 7.15, 1.25],
    [3.9, 8.15, 1.45],
  ])
    for (const d of [-1, 1]) append(m, finial(d * x, y, -0.1, d, s, gold));
  // gable ends
  for (const d of [-1, 1])
    for (let k = 0; k < 7; k++)
      append(m, box(d * 5.2, 4.8 + k * 0.32, -0.1, 0.1, 0.33, 6.2 * (1 - k / 7.4), k % 2 ? goldD : red, 0.5));
  append(
    m,
    put(
      lathe(
        [
          [0.5, 0],
          [0.42, 0.25],
          [0.46, 0.35],
          [0.26, 0.7],
          [0.3, 0.8],
          [0.14, 1.2],
          [0.16, 1.28],
          [0.03, 2.3],
        ],
        gold,
        0.35,
        12,
      ),
      0,
      8.05,
      -0.1,
    ),
  );
  return m;
}
function stupa(): Mesh {
  const m = emptyMesh();
  for (let k = 0; k < 4; k++) append(m, box(0, k * 0.3, 0, 2.7 - k * 0.42, 0.31, 2.7 - k * 0.42, k % 2 ? gold : white, 0.7));
  append(
    m,
    put(
      lathe(
        [
          [0.66, 0],
          [0.72, 0.1],
          [0.62, 0.25],
          [0.66, 0.6],
          [0.5, 1.0],
          [0.3, 1.25],
          [0.36, 1.32],
          [0.24, 1.55],
          [0.28, 1.62],
          [0.17, 1.9],
          [0.2, 1.96],
          [0.1, 2.4],
          [0.02, 3.2],
        ],
        (y) => (y > 1.28 || y < 0.12 ? gold : white),
        0.5,
        18,
      ),
      0,
      1.2,
      0,
    ),
  );
  return m;
}
function gate(): Mesh {
  const m = emptyMesh();
  for (const s of [-1, 1]) {
    append(m, box(s * 2.1, 0, 0, 0.8, 0.5, 0.8, hex('#d8cdb8'), 0.9));
    append(m, box(s * 2.1, 0.5, 0, 0.6, 2.6, 0.6, cream, 0.85));
    append(m, box(s * 2.1, 0.5, 0, 0.66, 0.14, 0.66, gold, 0.45));
    append(m, box(s * 2.1, 3, 0, 0.72, 0.16, 0.72, gold, 0.45));
    for (let k = 0; k < 4; k++)
      append(m, box(s * 2.1, 3.9 + k * 0.3, 0, 0.7 - k * 0.16, 0.31, 0.7 - k * 0.16, k % 2 ? gold : cream, 0.5));
    append(m, put(ball([0, 0, 0], [0.12, 0.3, 0.12], gold, 0.4, 7), s * 2.1, 5.3, 0));
  }
  append(m, box(0, 3.16, 0, 5.2, 0.5, 0.56, cream, 0.85));
  append(m, box(0, 3.1, 0, 5.3, 0.1, 0.62, gold, 0.45));
  append(m, box(0, 3.66, 0, 5.3, 0.1, 0.62, gold, 0.45));
  for (let k = 0; k < 5; k++)
    append(m, box(0, 3.76 + k * 0.26, 0, 2.5 - k * 0.5, 0.27, 0.42 - k * 0.05, k % 2 ? goldD : gold, 0.45));
  append(m, put(ball([0, 0, 0], [0.1, 0.34, 0.1], gold, 0.4, 7), 0, 5.2, 0));
  return m;
}
function sala(): Mesh {
  const m = emptyMesh();
  append(m, box(0, 0, 0, 6.6, 0.5, 4.6, hex('#c9b9a2'), 0.9));
  append(m, box(0, 0.44, 0, 6.72, 0.07, 4.72, gold, 0.5));
  append(m, steps(1.1, 2.3, 0.5, 0.9, 3, hex('#d8cdb8')));
  for (const x of [-3.05, 0, 3.05]) for (const z of [-2.05, 2.05]) append(m, pillar(x, z, 0.5, 2.5, 0.13, hex('#9a2f2a'), gold));
  append(m, box(0, 2.95, 2.05, 6.5, 0.2, 0.18, wood));
  append(m, box(0, 2.95, -2.05, 6.5, 0.2, 0.18, wood));
  append(m, gable(-3.9, 3.9, 0, 3, 2.9, 4.4, 0.14, hex('#b4532f'), goldD));
  append(m, gable(-2.6, 2.6, 0, 1.9, 4.0, 5.4, 0.16, hex('#b4532f'), goldD));
  for (const d of [-1, 1]) {
    append(m, finial(d * 3.9, 4.45, 0, d, 0.75, gold));
    append(m, finial(d * 2.6, 5.45, 0, d, 0.95, gold));
    for (let k = 0; k < 4; k++)
      append(m, box(d * 2.5, 4.1 + k * 0.3, 0, 0.08, 0.31, 3.2 * (1 - k / 4.3), k % 2 ? goldD : red, 0.55));
  }
  // a mat to sit on
  append(m, box(0, 0.51, -0.4, 3.6, 0.025, 1.9, hex('#c9a25a'), 0.95));
  for (const x of [-1.5, -0.5, 0.5, 1.5]) append(m, box(x, 0.515, -0.4, 0.16, 0.026, 1.9, red, 0.95));
  return m;
}
function school(): Mesh {
  const m = emptyMesh(),
    w = hex('#f1dfa9');
  append(m, box(0, 0, 0, 11.4, 0.3, 4.6, hex('#b9b0a1'), 0.9));
  append(m, box(0, 0.3, -0.5, 11, 2.6, 3.2, w, 0.9));
  append(m, box(0, 0.3, -0.5, 11.06, 0.7, 3.26, hex('#4f8cb0'), 0.85));
  for (const x of [-3.7, 0, 3.7]) {
    append(m, box(x - 1.1, 0.3, 1.12, 0.85, 2.0, 0.08, hex('#2f6688'), 0.7));
    append(m, box(x + 0.75, 1.15, 1.12, 1.5, 1.05, 0.08, hex('#2f6688'), 0.7));
    for (let k = 0; k < 5; k++) append(m, box(x + 0.75, 1.24 + k * 0.19, 1.17, 1.36, 0.07, 0.05, hex('#7fb2cc'), 0.6));
  }
  for (const x of [-5.4, -1.85, 1.85, 5.4]) append(m, pillar(x, 2.1, 0.3, 2.6, 0.1, white, white));
  append(m, gable(-6, 6, 0, 3, 2.85, 4.5, 0.02, hex('#b4532f'), hex('#8f3f25')));
  for (const d of [-1, 1])
    for (let k = 0; k < 5; k++) append(m, box(d * 5.45, 2.9 + k * 0.29, 0, 0.08, 0.3, 5.1 * (1 - k / 5.3), w, 0.9));
  append(m, box(0, 2.35, 2.22, 4.2, 0.55, 0.06, indigo, 0.7));
  return m;
}
function stallOf(c: Rgb): Mesh {
  const m = emptyMesh();
  for (const x of [-1.4, 1.4])
    for (const z of [-0.7, 0.7])
      append(m, tube([[x, 0, z] as V3, [x, 2.3 - z * 0.3, z] as V3], 0.045, 0.04, jit(bamboo), 0.9, 2, 6));
  append(m, box(0, 0.78, 0.1, 2.8, 0.06, 1.3, light, 0.9));
  append(m, box(0, 0.1, 0.72, 2.8, 0.7, 0.03, c, 0.95));
  // striped cloth roof with a scalloped edge
  for (let i = 0; i < 12; i++) {
    const x = -1.65 + (i + 0.5) * 0.275,
      col = i % 2 ? c : cream;
    append(m, beam([x, 2.62, -1.0], [x, 2.12, 1.15], 0.276, 0.025, col, 0.95));
    append(m, beam([x, 2.12, 1.15], [x, 1.9, 1.17], 0.2, 0.02, col, 0.95));
  }
  const heap = (x: number, z: number, cols: string[], r: number, n: number) => {
    append(m, put(basket([0, 0, 0], 0.27, 0.14), x, 0.84, z));
    for (let i = 0; i < n; i++) {
      const a = i * 2.4,
        q = 0.17 * Math.sqrt((i % 7) / 7);
      append(
        m,
        ball(
          [x + Math.cos(a) * q, 1.02 + (i > 6 ? r * 1.3 : 0), z + Math.sin(a) * q],
          [r, r * 0.95, r],
          jit(hex(cols[i % cols.length])),
          0.5,
          5,
        ),
      );
    }
  };
  heap(-1.0, 0.25, ['#e08a2c', '#e6a23c'], 0.07, 10);
  heap(-0.35, 0.25, ['#c8453a', '#d9534a'], 0.065, 10);
  heap(0.3, 0.25, ['#7da23c', '#9cba3e'], 0.07, 10);
  heap(0.98, 0.25, ['#f0cf5a', '#dcb83c'], 0.075, 9);
  for (let i = 0; i < 5; i++)
    append(m, ball([-1.1 + i * 0.55, 1.96, 0.75], [0.055, 0.1, 0.055], jit(hex(i % 2 ? '#d8a63a' : '#c8753a')), 0.5, 5));
  return m;
}
function buffalo(): Mesh {
  const m = emptyMesh(),
    hide = hex('#4a4442');
  append(
    m,
    part(
      displace(
        (x, y, z) =>
          Math.min(
            ellipsoid([0, 0.98, 0.1], [0.42, 0.44, 0.95])(x, y, z),
            ellipsoid([0, 1.05, -0.95], [0.2, 0.24, 0.42])(x, y, z) - 0.02,
          ),
        (a, b, c) => noise3(a * 4, b * 4, c * 4) * 0.02,
      ),
      [-0.7, 0.4, -1.6],
      [0.7, 1.6, 1.3],
      0.07,
      (_p, n) => mul(hide, 0.85 + 0.25 * n[1]) as Rgb,
      0.85,
      900,
    ),
  );
  append(m, ball([0, 1.0, -1.42], [0.16, 0.17, 0.26], mul(hide, 0.85) as Rgb, 0.8, 8));
  for (const s of [-1, 1]) {
    for (const z of [-0.5, 0.7])
      append(
        m,
        tube([[s * 0.24, 0.8, z] as V3, [s * 0.25, 0.4, z + 0.03] as V3, [s * 0.25, 0, z] as V3], 0.12, 0.075, hide, 0.9, 4, 7),
      );
    append(
      m,
      sweep(
        [
          [s * 0.12, 1.22, -1.2],
          [s * 0.5, 1.28, -1.1],
          [s * 0.72, 1.38, -0.8],
          [s * 0.62, 1.46, -0.5],
        ] as V3[],
        {
          seg: 9,
          sides: 6,
          width: (t) => 0.06 * (1 - t * 0.8),
          thick: (t) => 0.045 * (1 - t * 0.8),
          up: [0, 1, 0],
          color: hex('#77706a'),
          rough: 0.5,
        },
      ),
    );
    append(m, ball([s * 0.3, 1.1, -1.12], [0.15, 0.05, 0.08], hide, 0.9, 5));
    append(m, ball([s * 0.13, 1.1, -1.5], [0.025, 0.03, 0.025], hex('#141210'), 0.2, 5));
  }
  append(m, tube([[0, 1.1, 1.0] as V3, [0.04, 0.8, 1.14] as V3, [0, 0.45, 1.1] as V3], 0.025, 0.04, hide, 0.9, 5, 5));
  return m;
}
function altar(): Parts {
  // the New Year table for the Devada: a white cloth with a gold edge, fruit, flowers, water, five candles and five incense sticks
  const near = emptyMesh(),
    glow = emptyMesh(),
    T = 0.86;
  append(near, box(0, T - 0.05, 0, 1.9, 0.06, 0.95, light));
  for (const x of [-0.85, 0.85]) for (const z of [-0.38, 0.38]) append(near, box(x, 0, z, 0.08, T, 0.08, dark));
  append(near, box(0, T, 0, 1.96, 0.014, 1.0, white, 0.95));
  append(near, box(0, 0.28, 0.5, 1.96, 0.59, 0.014, white, 0.95));
  append(near, box(0, 0.24, 0.505, 1.97, 0.07, 0.014, gold, 0.5));
  for (const s of [-1, 1]) {
    append(near, box(s * 0.98, 0.28, 0, 0.014, 0.59, 1.0, white, 0.95));
    for (let i = 0; i < 5; i++)
      append(
        near,
        ball(
          [s * (0.1 + i * 0.19), 0.72 - Math.sin(((i + 0.5) / 5) * Math.PI) * 0.1, 0.52],
          [0.035, 0.035, 0.02],
          i % 2 ? gold : hex('#e88aa5'),
          0.7,
          4,
        ),
      );
  }
  const tray = (x: number, z: number, s = 1) =>
    append(
      near,
      put(
        lathe(
          [
            [0.001, 0],
            [0.1, 0],
            [0.05, 0.07],
            [0.17, 0.12],
            [0.185, 0.14],
            [0.001, 0.13],
          ],
          gold,
          0.32,
          14,
        ),
        x,
        T,
        z,
        0,
        s,
      ),
    );
  tray(-0.32, 0.12);
  tray(0.32, 0.12);
  const fruit = ['#e08a2c', '#c8453a', '#7da23c', '#e6a23c', '#a8324a'];
  for (const s of [-1, 1])
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4,
        r = i < 6 ? 0.1 : 0.04;
      append(
        near,
        ball(
          [s * 0.32 + Math.cos(a) * r, T + 0.18 + (i < 6 ? 0 : 0.08), 0.12 + Math.sin(a) * r],
          [0.052, 0.05, 0.052],
          jit(hex(fruit[(i + (s > 0 ? 2 : 0)) % 5])),
          0.45,
          6,
        ),
      );
    }
  // a hand of bananas and two young coconuts
  for (let i = 0; i < 7; i++)
    append(
      near,
      tube(
        [
          [-0.1 + i * 0.033, T + 0.02, 0.33] as V3,
          [-0.1 + i * 0.035, T + 0.06, 0.41] as V3,
          [-0.1 + i * 0.036, T + 0.14, 0.45] as V3,
        ],
        0.02,
        0.012,
        jit(hex('#e2bf3e')),
        0.6,
        4,
        5,
      ),
    );
  // baysei: banana-leaf towers in tiers
  for (const s of [-1, 1]) {
    append(
      near,
      put(
        lathe(
          [
            [0.1, 0],
            [0.13, 0.07],
            [0.12, 0.1],
          ],
          gold,
          0.35,
          12,
        ),
        s * 0.72,
        T,
        -0.12,
      ),
    );
    for (let k = 0; k < 4; k++)
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + k * 0.35,
          r = 0.115 - k * 0.02,
          y = T + 0.1 + k * 0.11;
        append(
          near,
          tube(
            [
              [s * 0.72 + Math.cos(a) * r, y, -0.12 + Math.sin(a) * r] as V3,
              [s * 0.72 + Math.cos(a) * (r + 0.035), y + 0.11, -0.12 + Math.sin(a) * (r + 0.035)] as V3,
            ],
            0.018,
            0.003,
            jit(hex('#4f8a2c'), 0.1),
            0.6,
            2,
            4,
          ),
        );
      }
    append(near, ball([s * 0.72, T + 0.6, -0.12], [0.045, 0.07, 0.045], white, 0.6, 7));
    // vases of lotus and jasmine
    append(
      near,
      put(
        lathe(
          [
            [0.05, 0],
            [0.08, 0.08],
            [0.045, 0.18],
            [0.06, 0.22],
          ],
          indigo,
          0.3,
          10,
        ),
        s * 0.5,
        T,
        -0.3,
      ),
    );
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05,
        p: V3 = [s * 0.5 + Math.cos(a) * 0.1, T + 0.42 + (i % 3) * 0.06, -0.3 + Math.sin(a) * 0.08];
      append(near, tube([[s * 0.5, T + 0.2, -0.3] as V3, p], 0.007, 0.006, hex('#4f8a2c'), 0.8, 2, 4));
      append(near, ball(p, [0.04, 0.06, 0.04], jit(hex(i % 2 ? '#e88aa5' : '#f6e9ef')), 0.6, 5));
    }
  }
  // glasses of water and a bowl for the incense
  for (const x of [-0.13, 0.13])
    append(
      near,
      put(
        lathe(
          [
            [0.03, 0],
            [0.038, 0.1],
          ],
          hex('#cfe6ea'),
          0.1,
          10,
        ),
        x,
        T,
        -0.02,
      ),
    );
  append(
    near,
    put(
      lathe(
        [
          [0.05, 0],
          [0.085, 0.06],
          [0.08, 0.1],
          [0.001, 0.09],
        ],
        hex('#b4532f'),
        0.6,
        12,
      ),
      0,
      T,
      -0.28,
    ),
  );
  for (let i = 0; i < 5; i++) {
    append(
      near,
      tube(
        [[(i - 2) * 0.014, T + 0.09, -0.28] as V3, [(i - 2) * 0.026, T + 0.4, -0.29] as V3],
        0.004,
        0.003,
        hex('#a8392f'),
        0.9,
        1,
        4,
      ),
    );
    const x = (i - 2) * 0.115;
    append(near, tube([[x, T, 0.3] as V3, [x, T + 0.15, 0.3] as V3], 0.016, 0.015, hex('#f2d98c'), 0.5, 1, 7));
  }
  // a small roof of cloth and a star lantern above it
  for (const s of [-1, 1])
    append(near, tube([[s * 0.95, 0, -0.5] as V3, [s * 0.95, 2.35, -0.5] as V3], 0.03, 0.025, jit(bamboo), 0.9, 2, 6));
  append(
    near,
    tube([[-1.1, 2.32, -0.5] as V3, [0, 2.42, -0.5] as V3, [1.1, 2.32, -0.5] as V3], 0.025, 0.025, jit(bamboo), 0.9, 6, 6),
  );
  for (let i = 0; i < 9; i++)
    append(near, box(-0.88 + i * 0.22, 1.98 + Math.abs(i - 4) * 0.02, -0.5, 0.2, 0.32, 0.012, [red, gold, white][i % 3], 0.9));
  append(glow, put(starLantern(0.24), 0, 1.72, -0.42));
  return { near, glow };
}
const kit: Record<Kind, () => Parts> = {
  mango: () => {
    const g = mangoTree(17, 1, true),
      c = crown(g.canopy, 17);
    append(c.near!, g.m);
    return c;
  },
  bodhi: () => {
    const g = mangoTree(29, 1.9),
      c = crown(g.canopy, 29);
    append(c.near!, g.m);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      append(
        c.near!,
        tube(
          [
            [Math.cos(a) * 0.4, 1.3, Math.sin(a) * 0.4] as V3,
            [Math.cos(a) * 0.8, 0.4, Math.sin(a) * 0.8] as V3,
            [Math.cos(a) * 1.9, -0.05, Math.sin(a) * 1.9] as V3,
          ],
          0.22,
          0.08,
          hex('#7a6450'),
          0.95,
          6,
          6,
        ),
      );
    }
    // a saffron sash, as on revered trees
    append(
      c.near!,
      put(
        lathe(
          [
            [0.66, 0],
            [0.69, 0.12],
            [0.67, 0.3],
            [0.7, 0.42],
          ],
          hex('#e59a2c'),
          0.9,
          18,
        ),
        0,
        1.15,
        0,
      ),
    );
    return c;
  },
  coco: () => coco(6.2),
  palm: () => ({ leaves: sugarPalm(7, 3) }),
  banana: () => ({ leaves: banana(5, 1.05) }),
  bush: () => ({ leaves: bush(Q, 0.55, null) }),
  bloom: () => ({ leaves: bush(Q, 0.55, hex('#df6f93')) }),
  flowers: () => {
    const leaves = emptyMesh();
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4,
        r = 0.16 * Math.sqrt(i),
        h = 0.22 + Q() * 0.16,
        p: V3 = [Math.cos(a) * r, h, Math.sin(a) * r];
      append(leaves, tube([[p[0], 0, p[2]] as V3, p], 0.008, 0.006, hex('#5a8f35'), 0.8, 1, 3));
      append(leaves, ball(p, [0.05, 0.035, 0.05], jit(hex(['#f0c33c', '#e5762c', '#f4f0e6'][i % 3])), 0.7, 4));
    }
    return { leaves };
  },
  fence: () => {
    const near = emptyMesh();
    for (let i = 0; i < 4; i++)
      append(near, tube([[-1.5 + i, 0, 0] as V3, [-1.5 + i + 0.02, 1, 0] as V3], 0.045, 0.04, jit(bamboo), 0.85, 2, 6));
    for (const y of [0.42, 0.78])
      append(
        near,
        tube([[-1.55, y, 0.03] as V3, [0, y + 0.02, 0.05] as V3, [1.55, y, 0.03] as V3], 0.03, 0.028, jit(bamboo), 0.85, 4, 6),
      );
    return { near };
  },
  bench: () => {
    const near = emptyMesh();
    for (const dz of [-0.13, 0.02, 0.17]) append(near, beam([-1.3, 0.44, dz], [1.3, 0.44, dz], 0.135, 0.05, jit(light, 0.14)));
    for (const lx of [-1.05, 1.05]) append(near, box(lx, 0, 0.02, 0.08, 0.42, 0.34, dark));
    return { near };
  },
  jar: () => ({ near: jar(1, hex('#9a5f38')) }),
  hay: () => {
    const near = part(
      displace(ellipsoid([0, 0.75, 0], [1.4, 1.55, 1.4]), (a, b, c) => noise3(a * 5, b * 9, c * 5) * 0.1),
      [-1.7, 0, -1.7],
      [1.7, 2.6, 1.7],
      0.13,
      (p, n) => mul(mixRgb(strawD, straw, 0.5 + 0.5 * noise3(p[0] * 9, p[1] * 20, p[2] * 9)), 0.85 + 0.2 * n[1]) as Rgb,
      0.98,
      1100,
    );
    append(near, tube([[0, 2, 0] as V3, [0.03, 2.9, 0] as V3], 0.04, 0.03, bamboo, 0.9, 1, 6));
    return { near };
  },
  sheaf: () => {
    const near = emptyMesh();
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4,
        r = 0.05 + (i % 4) * 0.03;
      append(
        near,
        tube(
          [
            [Math.cos(a) * r * 2, 0, Math.sin(a) * r * 2] as V3,
            [Math.cos(a) * r * 0.6, 0.4, Math.sin(a) * r * 0.6] as V3,
            [Math.cos(a) * r * 3, 0.85, Math.sin(a) * r * 3] as V3,
          ],
          0.03,
          0.045,
          jit(straw),
          0.98,
          3,
          4,
        ),
      );
    }
    return { near };
  },
  hut: () => {
    const near = emptyMesh();
    for (const x of [-1.45, 1.45])
      for (const z of [-1.05, 1.05]) append(near, tube([[x, 0, z] as V3, [x, 2, z] as V3], 0.06, 0.05, jit(bamboo), 0.9, 2, 6));
    append(near, box(0, 0.55, 0, 2.9, 0.07, 2.1, light));
    append(near, gable(-1.9, 1.9, 0, 1.6, 1.85, 2.9, 0.06, straw, strawD));
    return { near };
  },
  coop: () => {
    const near = emptyMesh();
    append(near, box(0, 0.35, 0, 1.9, 0.08, 1.3, light));
    for (const x of [-0.85, 0.85]) for (const z of [-0.55, 0.55]) append(near, box(x, 0, z, 0.08, 1.2, 0.08, dark));
    for (let i = 0; i < 11; i++)
      for (const z of [-0.58, 0.58]) append(near, box(-0.85 + i * 0.17, 0.42, z, 0.03, 0.75, 0.03, jit(bamboo)));
    append(near, gable(-1.15, 1.15, 0, 0.95, 1.15, 1.75, 0.03, straw, strawD));
    // hens
    for (const [x, z, y, c] of [
      [0.2, 1.3, 0.5, '#c8753a'],
      [-0.6, 1.55, 2.2, '#f0e6d4'],
      [1.3, 0.9, -0.7, '#7a4a2a'],
    ] as const) {
      const H = emptyMesh(),
        col = hex(c);
      append(H, ball([0, 0.24, 0], [0.12, 0.13, 0.18], col, 0.85, 7));
      append(H, ball([0, 0.42, 0.15], [0.06, 0.07, 0.07], col, 0.85, 6));
      append(H, ball([0, 0.49, 0.15], [0.015, 0.04, 0.05], red, 0.7, 4));
      append(H, ball([0, 0.41, 0.23], [0.02, 0.02, 0.04], hex('#e6a23c'), 0.6, 4));
      append(H, tube([[0, 0.28, -0.14] as V3, [0, 0.46, -0.28] as V3], 0.07, 0.03, mul(col, 0.8) as Rgb, 0.9, 2, 5));
      for (const s of [-1, 1])
        append(H, tube([[s * 0.05, 0.14, 0] as V3, [s * 0.05, 0, 0.02] as V3], 0.012, 0.012, hex('#e6a23c'), 0.7, 1, 4));
      append(near, put(H, x, 0, z, y));
    }
    return { near };
  },
  cart: () => {
    const near = emptyMesh();
    append(near, box(0, 0.75, 0.2, 1.1, 0.08, 1.9, light));
    for (const s of [-1, 1]) {
      append(near, box(s * 0.55, 0.83, 0.2, 0.05, 0.4, 1.9, wood));
      const R = 0.62,
        w = emptyMesh();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU,
          b = ((i + 1) / 16) * TAU;
        append(
          w,
          beam([0, Math.sin(a) * R, Math.cos(a) * R], [0, Math.sin(b) * R, Math.cos(b) * R], 0.07, 0.08, wood, 0.9, [1, 0, 0]),
        );
        if (i % 2 === 0) append(w, beam([0, 0, 0], [0, Math.sin(a) * R, Math.cos(a) * R], 0.04, 0.05, light, 0.9, [1, 0, 0]));
      }
      append(near, put(w, s * 0.72, R + 0.03, 0.3));
      append(
        near,
        tube([[s * 0.3, 0.7, -0.7] as V3, [s * 0.16, 0.75, -1.6] as V3, [0, 1.0, -2.3] as V3], 0.045, 0.035, wood, 0.9, 6, 6),
      );
    }
    for (let i = 0; i < 7; i++)
      append(near, ball([-0.3 + (i % 3) * 0.3, 0.98, -0.3 + Math.floor(i / 3) * 0.42], [0.25, 0.17, 0.25], jit(straw), 0.98, 6));
    return { near };
  },
  sala: () => ({ near: sala() }),
  vihara: () => ({ near: vihara() }),
  stupa: () => ({ near: stupa() }),
  gate: () => ({ near: gate() }),
  school: () => ({ near: school() }),
  flag: () => {
    const near = emptyMesh();
    append(near, box(0, 0, 0, 0.9, 0.2, 0.9, stone));
    append(near, box(0, 0.2, 0, 0.55, 0.2, 0.55, stone));
    append(near, tube([[0, 0.3, 0] as V3, [0, 6, 0] as V3], 0.045, 0.03, hex('#d8d4cc'), 0.4, 3, 8));
    append(near, ball([0, 6.05, 0], [0.08, 0.08, 0.08], gold, 0.3, 7));
    // the flag of Cambodia: blue, red twice as tall, blue, with a white temple
    const W = 1.5;
    for (let i = 0; i < 8; i++) {
      const x0 = 0.04 + (i * W) / 8,
        z = (k: number) => Math.sin(k * 0.8) * 0.08;
      for (const [y, h, c] of [
        [4.9, 0.25, '#1b3c93'],
        [5.15, 0.5, '#c8202f'],
        [5.65, 0.25, '#1b3c93'],
      ] as const)
        append(near, beam([x0, y + h / 2, z(i)], [x0 + W / 8, y + h / 2, z(i + 1)], 0.012, h, hex(c), 0.9));
    }
    for (const s of [0.05, -0.05])
      for (const [x, h] of [
        [0.6, 0.15],
        [0.77, 0.24],
        [0.94, 0.15],
      ])
        append(near, box(x, 5.28, Math.sin(4 * 0.8) * 0.08 + s * 0.6, 0.11, h, 0.012, white, 0.9));
    append(near, box(0.77, 5.23, Math.sin(4 * 0.8) * 0.08, 0.56, 0.06, 0.07, white, 0.9));
    return { near };
  },
  stall: () => ({ near: stallOf(red) }),
  mats: () => {
    const near = emptyMesh();
    append(near, box(0, 0, 0, 2.6, 0.02, 1.7, hex('#c9a25a'), 0.95));
    for (let i = 0; i < 5; i++) append(near, box(-1.04 + i * 0.52, 0.002, 0, 0.13, 0.021, 1.7, i % 2 ? indigo : red, 0.95));
    append(near, put(basket([0, 0, 0], 0.24, 0.2), 0.7, 0.02, -0.3));
    for (let i = 0; i < 5; i++)
      append(
        near,
        ball(
          [0.7 + Math.cos(i * 1.3) * 0.1, 0.25, -0.3 + Math.sin(i * 1.3) * 0.1],
          [0.07, 0.065, 0.07],
          jit(hex('#e9dcc0')),
          0.7,
          5,
        ),
      );
    append(
      near,
      put(
        lathe(
          [
            [0.07, 0],
            [0.11, 0.1],
            [0.06, 0.2],
            [0.03, 0.24],
          ],
          stone,
          0.35,
          10,
        ),
        -0.5,
        0.02,
        0.2,
      ),
    );
    return { near };
  },
  stage: () => {
    const near = emptyMesh(),
      glow = emptyMesh();
    append(near, box(0, 0, 0, 8.4, 0.9, 4.2, dark));
    for (let i = 0; i < 14; i++) append(near, box(-3.9 + i * 0.6, 0.86, 0, 0.58, 0.06, 4.3, jit(light, 0.1)));
    for (let i = 0; i < 14; i++) append(near, box(-3.9 + i * 0.6, 0.1, 2.12, 0.56, 0.74, 0.03, i % 2 ? red : gold, 0.95));
    append(near, steps(1, 2.1, 0.9, 1.5, 5, light));
    for (const x of [-4.05, 4.05])
      for (const z of [-2, 1.9]) append(near, tube([[x, 0.9, z] as V3, [x, 4.3, z] as V3], 0.06, 0.055, jit(bamboo), 0.9, 2, 7));
    // painted backcloth: sunrise behind a temple
    append(near, box(0, 0.95, -2, 8.0, 3.3, 0.05, hex('#f0b33c'), 0.95));
    append(
      near,
      put(
        lathe(
          [
            [0.001, 0],
            [1.1, 0.001],
            [1.1, 0.03],
            [0.001, 0.031],
          ],
          hex('#e5542c'),
          0.9,
          26,
        ),
        0,
        0,
        0,
      ),
    );
    for (const [x, h, w] of [
      [-2.6, 1.0, 0.8],
      [-1.35, 1.5, 0.9],
      [0, 2.2, 1.1],
      [1.35, 1.5, 0.9],
      [2.6, 1.0, 0.8],
    ])
      for (let k = 0; k < 7; k++)
        append(near, box(x, 1.25 + (h * k) / 7, -1.95, w * (1 - (k / 7) ** 1.6), h / 7 + 0.01, 0.05, hex('#8f3a2a'), 0.95));
    append(near, box(0, 0.95, -1.95, 7.9, 0.34, 0.06, hex('#8f3a2a'), 0.95));
    append(near, gable(-4.5, 4.5, 0, 2.6, 4.2, 4.9, 0.02, red, gold));
    for (const s of [-1, 1]) {
      append(near, box(s * 3.4, 0.92, 1.3, 0.7, 1.3, 0.6, hex('#26221f'), 0.7));
      for (const [y, r] of [
        [1.3, 0.24],
        [1.85, 0.14],
      ])
        append(near, ball([s * 3.4, y, 1.6], [r, r, 0.05], hex('#57504a'), 0.5, 8));
    }
    for (let i = 0; i < 12; i++)
      append(
        glow,
        ball(
          [-3.9 + i * 0.71, 4.08 - Math.sin(((i % 4) / 4) * Math.PI) * 0.12, 2.3],
          [0.07, 0.09, 0.07],
          hex(['#f0c24a', '#d8403a', '#3f9c62'][i % 3]),
          0.5,
          6,
        ),
      );
    return { near, glow };
  },
  boat: () => {
    const near = emptyMesh(),
      N = 14;
    for (let i = 0; i < N; i++) {
      const a = i / N,
        b = (i + 1) / N,
        w = (t: number) => 0.5 * Math.sin(Math.PI * Math.min(0.97, Math.max(0.03, t))) ** 0.6,
        y = (t: number) => 0.06 + 0.42 * (2 * t - 1) ** 4,
        z = (t: number) => (t - 0.5) * 4.6;
      append(near, beam([0, y(a), z(a)], [0, y(b), z(b)], w((a + b) / 2) * 1.5, 0.05, jit(wood, 0.06), 0.8));
      for (const s of [-1, 1])
        append(
          near,
          beam([s * w(a), y(a) + 0.2, z(a)], [s * w(b), y(b) + 0.2, z(b)], 0.05, 0.34, jit(i % 2 ? wood : light, 0.05), 0.8),
        );
    }
    for (const z of [-1, 0.9]) append(near, box(0, 0.26, z, 0.95, 0.04, 0.24, light));
    append(near, tube([[0.3, 0.3, -1.6] as V3, [0.55, 0.75, 1.2] as V3], 0.022, 0.022, bamboo, 0.8, 1, 5));
    return { near };
  },
  bridge: () => {
    const near = emptyMesh(),
      h = (z: number) => (Math.abs(z) < 2.2 ? 0.75 : 0.75 * (1 - (Math.abs(z) - 2.2) / 2.6)),
      N = 34;
    for (let i = 0; i < N; i++) {
      const z = -4.8 + ((i + 0.5) * 9.6) / N;
      append(near, box(0, h(z) - 0.06, z, 2.84, 0.06, 9.6 / N - 0.02, jit(light, 0.13)));
    }
    for (const s of [-1, 1]) {
      for (const z of [-4.6, -2.3, 0, 2.3, 4.6]) append(near, box(s * 1.42, -0.1, z, 0.12, h(z) + 1.05, 0.12, dark));
      for (const [a, b] of [
        [-4.6, -2.3],
        [-2.3, 0],
        [0, 2.3],
        [2.3, 4.6],
      ])
        for (const y of [0.5, 0.88]) append(near, beam([s * 1.42, h(a) + y, a], [s * 1.42, h(b) + y, b], 0.07, 0.07, jit(wood)));
    }
    return { near };
  },
  lotus: () => {
    const leaves = emptyMesh();
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4,
        r = 0.5 * Math.sqrt(i),
        x = Math.cos(a) * r,
        z = Math.sin(a) * r * 0.7;
      append(
        leaves,
        put(
          lathe(
            [
              [0.001, 0],
              [0.26, 0.012],
              [0.3, 0.035],
            ],
            jit(hex('#4d8a45'), 0.14),
            0.45,
            11,
          ),
          x,
          0.05,
          z,
        ),
      );
      if (i % 3 === 0) {
        append(leaves, tube([[x, 0, z] as V3, [x, 0.36, z] as V3], 0.012, 0.01, hex('#5a8f45'), 0.8, 1, 4));
        for (let k = 0; k < 9; k++) {
          const b = k * 2.4,
            q = k < 5 ? 0.075 : 0.035;
          append(
            leaves,
            ball(
              [x + Math.cos(b) * q, 0.42, z + Math.sin(b) * q],
              [0.035, 0.085, 0.035],
              jit(hex(k < 5 ? '#e88aa5' : '#f4b6c8'), 0.06),
              0.6,
              4,
            ),
          );
        }
      }
    }
    return { leaves };
  },
  reeds: () => {
    const leaves = emptyMesh();
    for (let i = 0; i < 34; i++) {
      const a = i * 2.4,
        r = 0.13 * Math.sqrt(i),
        h = 0.7 + Q() * 0.7,
        p: V3 = [Math.cos(a) * r * 1.8, 0, Math.sin(a) * r * 0.7];
      append(
        leaves,
        tube(
          [p, add(p, [0.03, h * 0.6, 0]), add(p, [0.12 * (Q() - 0.5), h, 0.06])],
          0.016,
          0.004,
          jit(hex('#7b9a45')),
          0.8,
          3,
          3,
        ),
      );
      if (i % 6 === 0) append(leaves, ball(add(p, [0, h, 0]), [0.03, 0.11, 0.03], hex('#7a4a2a'), 0.9, 4));
    }
    return { leaves };
  },
  rock: () => ({
    near: part(
      displace(ellipsoid([0, 0.2, 0], [0.55, 0.42, 0.45]), (a, b, c) => noise3(a * 3, b * 3, c * 3) * 0.16),
      [-0.8, 0, -0.8],
      [0.8, 0.9, 0.8],
      0.07,
      (p, n) => mul(stone, 0.75 + 0.25 * n[1] + 0.15 * noise3(p[0] * 9, p[1] * 9, p[2] * 9)) as Rgb,
      0.95,
      350,
    ),
  }),
  hedge: () => ({
    near: part(
      displace(
        ellipsoid([0, 3.2, 0], [6.5, 4, 3.5]),
        (a, b, c) => noise3(a * 0.5, b * 0.5, c * 0.5) * 1.3 + noise3(a * 1.6, b * 1.6, c * 1.6) * 0.45,
      ),
      [-9, 0, -6],
      [9, 9, 6],
      0.5,
      (p, n) =>
        mul(
          mixRgb(hex('#3f6e38'), hex('#86a862'), 0.5 + 0.5 * n[1]),
          0.9 + 0.16 * noise3(p[0] * 1.9, p[1] * 1.9, p[2] * 1.9),
        ) as Rgb,
      0.95,
      900,
    ),
  }),
  altar,
  home: () => {
    const h = house(true),
      glow = emptyMesh();
    for (const l of h.lantern) append(glow, put(starLantern(0.3), ...l));
    return { near: h.m, glow };
  },
  lantern: () => {
    const near = emptyMesh();
    append(
      near,
      tube(
        [[0, 0, 0] as V3, [0, 2.5, 0] as V3, [0.15, 2.9, 0] as V3, [0.55, 3.0, 0] as V3],
        0.045,
        0.025,
        jit(bamboo),
        0.9,
        8,
        6,
      ),
    );
    return { near, glow: put(starLantern(0.34), 0.55, 2.5, 0) };
  },
  well: () => {
    const near = put(
      lathe(
        [
          [0.75, 0],
          [0.75, 0.7],
          [0.58, 0.72],
          [0.58, 0.35],
          [0.001, 0.34],
        ],
        (y) => (y < 0.36 ? hex('#2a4a52') : jit(stone, 0.05)),
        0.9,
        18,
      ),
      0,
      0,
      0,
    );
    for (const s of [-1, 1]) append(near, box(s * 0.68, 0, 0, 0.1, 1.9, 0.1, dark));
    append(near, tube([[-0.75, 1.85, 0] as V3, [0.75, 1.85, 0] as V3], 0.05, 0.05, light, 0.9, 1, 7));
    append(near, tube([[0.1, 1.85, 0] as V3, [0.1, 0.95, 0] as V3], 0.012, 0.012, bamboo, 0.9, 1, 4));
    append(
      near,
      put(
        lathe(
          [
            [0.1, 0],
            [0.14, 0.2],
            [0.13, 0.2],
            [0.001, 0.05],
          ],
          hex('#8a8f94'),
          0.4,
          10,
        ),
        0.1,
        0.76,
        0,
      ),
    );
    return { near };
  },
  scarecrow: () => {
    const near = emptyMesh();
    append(near, tube([[0, 0, 0] as V3, [0, 1.7, 0] as V3], 0.04, 0.035, bamboo, 0.9, 1, 6));
    append(near, tube([[-0.7, 1.25, 0] as V3, [0.7, 1.25, 0] as V3], 0.03, 0.03, bamboo, 0.9, 1, 6));
    append(near, box(0, 0.75, 0, 0.5, 0.62, 0.2, indigo, 0.95));
    for (const s of [-1, 1]) append(near, box(s * 0.42, 1.15, 0, 0.4, 0.2, 0.16, indigo, 0.95));
    append(near, ball([0, 1.62, 0], [0.16, 0.18, 0.16], straw, 0.95, 8));
    append(
      near,
      put(
        lathe(
          [
            [0.42, 0],
            [0.2, 0.12],
            [0.02, 0.26],
          ],
          jit(strawD),
          0.95,
          14,
        ),
        0,
        1.68,
        0,
      ),
    );
    append(near, box(0, 1.36, 0.02, 0.34, 0.1, 0.24, red, 0.95));
    return { near };
  },
  buffalo: () => ({ near: buffalo() }),
  rice: () => {
    const leaves = emptyMesh();
    for (let i = 0; i < 60; i++) {
      const p: V3 = [(Q() - 0.5) * 1.9, 0, (Q() - 0.5) * 1.1],
        h = 0.5 + Q() * 0.22,
        c = jit(mixRgb(hex('#8fae3c'), hex('#d3b548'), Q()), 0.1),
        b = leaves.pos.length / 3,
        a = Q() * TAU,
        d: V3 = [Math.cos(a), 0, Math.sin(a)];
      for (const [q, k] of [
        [add(p, mul(d, -0.035)), 0.7],
        [add(p, mul(d, 0.035)), 0.7],
        [add(p, [d[0] * 0.05, h * 0.75, d[2] * 0.05]), 1],
        [add(p, [d[0] * 0.24, h * 0.86, d[2] * 0.24]), 1.25],
      ] as [V3, number][]) {
        leaves.pos.push(...q);
        leaves.nor.push(0, 1, 0);
        leaves.col.push(...(mul(c, k) as Rgb), 0.8);
        leaves.uv.push(0, 0);
      }
      leaves.idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
    }
    return { leaves };
  },
  fern: () => {
    const leaves = emptyMesh();
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * TAU,
        d: V3 = [Math.cos(a), 0, Math.sin(a)],
        side: V3 = [-d[2], 0, d[0]],
        c = jit(hex('#4d8a35'), 0.14);
      for (let k = 1; k < 9; k++) {
        const t = k / 9,
          p = add(mul(d, 0.75 * t), [0, 0.6 * Math.sin(t * 2.4), 0]),
          w = 0.2 * (1 - t) + 0.03;
        for (const s of [-1, 1]) {
          const b = leaves.pos.length / 3;
          for (const q of [p, add(p, mul(d, 0.07)), add(p, add(mul(side, s * w), [0, -0.03, 0]))]) {
            leaves.pos.push(...q);
            leaves.nor.push(0, 1, 0);
            leaves.col.push(...c, 0.7);
            leaves.uv.push(0, 0);
          }
          leaves.idx.push(b, b + 1, b + 2);
        }
      }
    }
    return { leaves };
  },
};
/** The house you can go into, in pieces, so the walls and roof in front of the camera can step aside. */
function bigHouse(): Record<string, Mesh> {
  const H = HOUSE,
    F = H.y,
    W = H.wall,
    base = emptyMesh(),
    roof = emptyMesh(),
    glow = emptyMesh(),
    walls: Record<'n' | 's' | 'e' | 'w', Mesh> = { n: emptyMesh(), s: emptyMesh(), e: emptyMesh(), w: emptyMesh() },
    cP = PORCH_Z;
  for (const x of [-4.4, -1.5, 1.5, 4.4])
    for (const z of [-2.5, 0.2, 2.6, cP - 0.1]) {
      append(base, box(x, 0, z, 0.34, 0.22, 0.34, jit(stone, 0.06)));
      append(base, box(x, 0.2, z, 0.22, F - 0.2, 0.22, jit(dark)));
    }
  for (const z of [-2.5, 0.2, 2.6, cP - 0.1]) append(base, box(0, F - 0.3, z, H.hx * 2 + 0.3, 0.2, 0.16, dark));
  const n = 34;
  for (let i = 0; i < n; i++) {
    const z = -H.hz - 0.08 + ((i + 0.5) * (H.hz + cP + 0.16)) / n;
    append(
      base,
      box(
        0,
        F - 0.09,
        z,
        H.hx * 2 + 0.2,
        0.09,
        (H.hz + cP + 0.16) / n - 0.012,
        jit(mixRgb(light, hex('#a8763f'), 0.4), 0.1),
        0.62,
      ),
    );
  }
  // steps
  const k = 11;
  for (let i = 0; i < k; i++)
    append(
      base,
      box(
        H.stairX,
        F * (1 - (i + 0.5) / k) - 0.06,
        cP + ((i + 0.5) * H.run) / k,
        H.stairHalf * 2,
        0.06,
        H.run / k + 0.05,
        jit(light, 0.1),
      ),
    );
  for (const s of [-1, 1]) {
    const x = H.stairX + s * (H.stairHalf + 0.07);
    append(base, beam([x, F - 0.14, cP], [x, -0.02, cP + H.run + 0.05], 0.08, 0.3, dark));
    append(base, beam([x, F + 0.9, cP], [x, 0.92, cP + H.run], 0.08, 0.08, light));
    for (let i = 0; i <= 7; i++) append(base, box(x, F * (1 - i / 7) - 0.05, cP + (H.run * i) / 7, 0.06, 0.95, 0.06, jit(wood)));
  }
  // porch rail
  const rail = (a: V3, b: V3) => {
    append(base, beam(add(a, [0, 0.9, 0]), add(b, [0, 0.9, 0]), 0.1, 0.07, light));
    append(base, beam(add(a, [0, 0.14, 0]), add(b, [0, 0.14, 0]), 0.07, 0.06, dark));
    const L = Math.hypot(...sub(b, a)),
      N = Math.round(L / 0.24);
    for (let i = 0; i <= N; i++)
      append(
        base,
        put(
          lathe(
            [
              [0.022, 0.12],
              [0.034, 0.34],
              [0.018, 0.46],
              [0.034, 0.6],
              [0.022, 0.9],
            ],
            jit(wood, 0.08),
            0.9,
            6,
          ),
          ...(a.map((v, j) => mix(v, b[j], i / N)) as V3),
        ),
      );
  };
  rail([-H.hx, F, cP], [H.stairX - H.stairHalf - 0.08, F, cP]);
  rail([H.stairX + H.stairHalf + 0.08, F, cP], [H.hx, F, cP]);
  rail([-H.hx, F, H.hz + 0.1], [-H.hx, F, cP]);
  rail([H.hx, F, H.hz + 0.1], [H.hx, F, cP]);
  for (const x of [-4.4, -1.5, 1.5, 4.4]) append(base, box(x, F, cP - 0.1, 0.14, W - 0.1, 0.14, dark));
  // plank walls with openings
  const wall = (m: Mesh, a: V3, b: V3, out: V3, holes: [number, number, number, number][]) => {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]),
      N = Math.round(L / 0.22),
      d = norm(sub(b, a));
    for (let i = 0; i < N; i++) {
      const s = ((i + 0.5) / N) * L,
        p = add(a, mul(d, s)),
        h = holes.find((o) => Math.abs(s - o[0]) < o[1]),
        c = jit(mixRgb(wood, light, 0.25), 0.1),
        pl = (y0: number, y1: number) =>
          y1 > y0 && append(m, beam(add(p, [0, y0, 0]), add(p, [0, y1, 0]), L / N - 0.008, 0.06, c, 0.85, out));
      if (h) {
        pl(0, h[2]);
        pl(h[3], W);
      } else pl(0, W);
    }
    append(m, beam(add(a, [0, W, 0]), add(b, [0, W, 0]), 0.14, 0.14, dark));
    for (const o of holes) {
      const at = (s: number, y: number): V3 => add(add(a, mul(d, s)), [0, y, 0]);
      for (const y of [o[2], o[3]]) if (y > 0.05) append(m, beam(at(o[0] - o[1], y), at(o[0] + o[1], y), 0.13, 0.08, dark));
      for (const s of [-1, 1])
        append(m, beam(at(o[0] + s * o[1], Math.max(0, o[2])), at(o[0] + s * o[1], o[3]), 0.13, 0.08, dark, 0.9, out));
    }
  };
  const win = (s: number): [number, number, number, number] => [s, 0.55, 0.75, 1.75];
  wall(walls.s, [-H.hx, F, H.hz], [H.hx, F, H.hz], [0, 0, 1], [win(1.6), win(4.6), [H.doorX + H.hx, H.doorHalf, 0, 2]]);
  wall(walls.n, [-H.hx, F, -H.hz], [H.hx, F, -H.hz], [0, 0, -1], [win(2.6), win(7.4)]);
  wall(walls.w, [-H.hx, F, -H.hz], [-H.hx, F, H.hz], [-1, 0, 0], [win(2.9)]);
  wall(walls.e, [H.hx, F, -H.hz], [H.hx, F, H.hz], [1, 0, 0], [win(2.9)]);
  // krama curtains and a calendar on the back wall
  for (const x of [-3, -0.0])
    for (const s of [-1, 1])
      append(
        walls.s,
        sweep(
          [
            [x + s * 0.5, F + 1.78, H.hz - 0.09],
            [x + s * 0.45, F + 1.3, H.hz - 0.1],
            [x + s * 0.52, F + 0.8, H.hz - 0.09],
          ] as V3[],
          {
            seg: 6,
            sides: 8,
            width: () => 0.16,
            thick: () => 0.025,
            up: [0, 0, 1],
            color: (t) => (Math.sin(t * 30) > 0 ? red : cream),
            rough: 0.95,
          },
        ),
      );
  append(walls.n, box(0.35, F + 1.15, -H.hz + 0.05, 0.62, 0.8, 0.02, cream, 0.95));
  append(walls.n, box(0.35, F + 1.62, -H.hz + 0.065, 0.56, 0.28, 0.02, gold, 0.8));
  for (let i = 0; i < 20; i++)
    append(
      walls.n,
      box(
        0.13 + (i % 5) * 0.11,
        F + 1.5 - Math.floor(i / 5) * 0.08,
        -H.hz + 0.065,
        0.07,
        0.045,
        0.012,
        i % 5 === 4 ? red : indigo,
        0.9,
      ),
    );
  // family pictures: simple painted scenes
  for (const [x, c] of [
    [-1.2, '#7fc0f2'],
    [-1.75, '#f0b33c'],
  ] as const) {
    append(walls.n, box(x, F + 1.35, -H.hz + 0.05, 0.42, 0.34, 0.03, goldD, 0.5));
    append(walls.n, box(x, F + 1.39, -H.hz + 0.07, 0.34, 0.26, 0.02, hex(c), 0.8));
    append(walls.n, box(x, F + 1.39, -H.hz + 0.085, 0.34, 0.09, 0.012, hex('#4f8a2c'), 0.8));
  }
  // roof: a steep main gable, a lower one over the porch
  const e = F + W;
  append(roof, gable(-H.hx - 0.6, H.hx + 0.6, 0, H.hz + 0.55, e - 0.12, e + 2.25, 0.2, hex('#b4532f'), hex('#8f3f25')));
  append(roof, gable(-H.hx - 0.4, H.hx + 0.4, H.hz + 0.95, 1.95, e - 0.42, e + 0.75, 0.05, hex('#b4532f'), hex('#8f3f25')));
  for (const d of [-1, 1]) {
    append(roof, finial(d * (H.hx + 0.6), e + 2.3, 0, d, 0.95, wood));
    for (let i = 0; i < 16; i++) {
      const z = -H.hz + ((i + 0.5) * H.hz * 2) / 16,
        h = 2.25 * (1 - Math.abs(z) / (H.hz + 0.55)) - 0.15;
      append(roof, box(d * H.hx, e, z, 0.06, Math.max(0.05, h), (H.hz * 2) / 16 - 0.008, jit(wood, 0.1)));
    }
  }
  append(glow, put(starLantern(0.34), 0.2, e - 0.65, cP + 0.1));
  append(glow, put(starLantern(0.24), -2.9, e - 0.6, cP + 0.1));
  shade([base, walls.n, walls.s, walls.e, walls.w, roof], occluder([base, walls.n, walls.s, walls.e, walls.w]));
  return { base, roof, glow, 'wall-n': walls.n, 'wall-s': walls.s, 'wall-e': walls.e, 'wall-w': walls.w };
}
const items: Record<KitKind, () => Parts> = {
  table: () => {
    const near = emptyMesh();
    append(
      near,
      put(
        lathe(
          [
            [0.62, 0],
            [0.64, 0.03],
            [0.62, 0.06],
            [0.001, 0.061],
          ],
          light,
          0.5,
          26,
        ),
        0,
        0.34,
        0,
      ),
    );
    for (let i = 0; i < 4; i++)
      append(near, box(Math.cos(i * 1.57 + 0.78) * 0.42, 0, Math.sin(i * 1.57 + 0.78) * 0.42, 0.07, 0.35, 0.07, dark));
    // a shared meal: rice, fish soup, greens, and tea
    const bowl = (x: number, z: number, r: number, c: Rgb, food: Rgb) => {
      append(
        near,
        put(
          lathe(
            [
              [r * 0.45, 0],
              [r, r * 0.55],
              [r * 0.94, r * 0.55],
            ],
            c,
            0.3,
            12,
          ),
          x,
          0.4,
          z,
        ),
      );
      append(near, ball([x, 0.4 + r * 0.42, z], [r * 0.9, r * 0.3, r * 0.9], food, 0.8, 8));
    };
    bowl(0, 0, 0.17, white, hex('#c8753a'));
    bowl(-0.33, 0.12, 0.11, indigo, white);
    bowl(0.33, 0.14, 0.11, indigo, white);
    bowl(0.05, -0.34, 0.12, white, hex('#6fa23a'));
    append(
      near,
      put(
        lathe(
          [
            [0.06, 0],
            [0.09, 0.07],
            [0.07, 0.14],
            [0.02, 0.17],
          ],
          hex('#3f6f8a'),
          0.3,
          10,
        ),
        -0.26,
        0.4,
        -0.24,
      ),
    );
    return { near };
  },
  stool: () => {
    const near = put(
      lathe(
        [
          [0.24, 0],
          [0.25, 0.03],
          [0.24, 0.05],
          [0.001, 0.051],
        ],
        light,
        0.7,
        16,
      ),
      0,
      0.29,
      0,
    );
    for (let i = 0; i < 4; i++)
      append(
        near,
        tube(
          [
            [Math.cos(i * 1.57 + 0.78) * 0.2, 0, Math.sin(i * 1.57 + 0.78) * 0.2] as V3,
            [Math.cos(i * 1.57 + 0.78) * 0.15, 0.3, Math.sin(i * 1.57 + 0.78) * 0.15] as V3,
          ],
          0.025,
          0.025,
          dark,
          0.9,
          1,
          6,
        ),
      );
    return { near };
  },
  mat: () => {
    const near = box(0, 0, 0, 2.5, 0.018, 1.9, hex('#c9a25a'), 0.95);
    for (let i = 0; i < 7; i++)
      append(near, box(-1.08 + i * 0.36, 0.002, 0, 0.12, 0.018, 1.9, [red, indigo, green][i % 3], 0.95));
    for (const z of [-0.9, 0.9]) append(near, box(0, 0.003, z, 2.5, 0.018, 0.1, red, 0.95));
    return { near };
  },
  bed: () => {
    const near = emptyMesh();
    for (const x of [-0.72, 0.72]) for (const z of [-0.62, 0.62]) append(near, box(x, 0, z, 0.1, 0.4, 0.1, dark));
    for (let i = 0; i < 9; i++) append(near, box(0, 0.38, -0.64 + i * 0.16, 1.7, 0.05, 0.14, jit(light, 0.1)));
    append(near, box(0, 0.43, 0, 1.6, 0.06, 1.34, cream, 0.95));
    append(near, box(0.12, 0.45, 0, 1.2, 0.07, 1.38, red, 0.95));
    for (let i = 0; i < 4; i++) append(near, box(-0.3 + i * 0.28, 0.455, 0, 0.05, 0.072, 1.385, cream, 0.95));
    append(near, ball([-0.62, 0.55, 0], [0.16, 0.09, 0.44], white, 0.95, 9));
    return { near };
  },
  cabinet: () => {
    const near = box(0, 0.08, 0, 1.15, 1.25, 0.45, wood, 0.6);
    append(near, box(0, 0, 0, 1.08, 0.1, 0.4, dark));
    append(near, box(0, 1.33, 0, 1.25, 0.05, 0.52, dark, 0.6));
    for (const s of [-1, 1]) {
      append(near, box(s * 0.28, 0.16, 0.235, 0.5, 0.6, 0.02, light, 0.6));
      append(near, box(s * 0.28, 0.82, 0.235, 0.5, 0.42, 0.02, hex('#9fc2c8'), 0.15));
      append(near, ball([s * 0.07, 0.48, 0.26], [0.02, 0.02, 0.02], gold, 0.3, 5));
    }
    append(
      near,
      put(
        lathe(
          [
            [0.07, 0],
            [0.1, 0.12],
            [0.05, 0.22],
            [0.06, 0.26],
          ],
          hex('#b4532f'),
          0.5,
          10,
        ),
        -0.35,
        1.38,
        0,
      ),
    );
    append(
      near,
      put(
        lathe(
          [
            [0.001, 0],
            [0.16, 0.02],
            [0.17, 0.04],
          ],
          gold,
          0.3,
          14,
        ),
        0.28,
        1.38,
        0.02,
      ),
    );
    return { near };
  },
  flowers: () => {
    const near = put(
      lathe(
        [
          [0.1, 0],
          [0.16, 0.16],
          [0.09, 0.36],
          [0.12, 0.42],
        ],
        indigo,
        0.3,
        14,
      ),
      0,
      0,
      0,
    );
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4,
        r = 0.05 + 0.05 * Math.sqrt(i),
        p: V3 = [Math.cos(a) * r, 0.68 + (i % 4) * 0.08 - r * 0.3, Math.sin(a) * r];
      append(near, tube([[0, 0.4, 0] as V3, p], 0.008, 0.006, hex('#4f8a2c'), 0.8, 1, 4));
      append(near, ball(p, [0.05, 0.065, 0.05], jit(hex(['#e88aa5', '#f6e9ef', '#f0c33c'][i % 3])), 0.6, 5));
    }
    return { near };
  },
  lamp: () => {
    const near = put(
        lathe(
          [
            [0.15, 0],
            [0.13, 0.04],
            [0.03, 0.07],
            [0.025, 1.0],
          ],
          dark,
          0.5,
          12,
        ),
        0,
        0,
        0,
      ),
      glow = put(
        lathe(
          [
            [0.2, 0],
            [0.21, 0.02],
            [0.12, 0.32],
            [0.11, 0.32],
          ],
          hex('#f6dfa4'),
          0.8,
          14,
        ),
        0,
        0.95,
        0,
      );
    return { near, glow };
  },
  hammock: () => {
    const near = emptyMesh();
    for (const s of [-1, 1])
      for (const z of [-0.35, 0.35])
        append(near, tube([[s * 1.15, 0, z] as V3, [s * 0.98, 1.15, 0] as V3], 0.035, 0.03, jit(bamboo), 0.9, 1, 6));
    append(near, tube([[-1.15, 0.06, 0] as V3, [1.15, 0.06, 0] as V3], 0.03, 0.03, bamboo, 0.9, 1, 6));
    const N = 16;
    for (let i = 0; i < N; i++)
      for (let k = 0; k < 5; k++) {
        const u = (t: number) => -0.95 + 1.9 * t,
          w = (t: number) => 0.34 * Math.sin(Math.PI * Math.min(0.94, Math.max(0.06, t))) ** 0.5,
          y = (t: number, v: number) => 0.45 + 0.68 * (2 * t - 1) ** 2 + 0.16 * v * v * Math.sin(Math.PI * t),
          v0 = (k + 0.5) / 2.5 - 1,
          a = i / N,
          b = (i + 1) / N;
        append(
          near,
          beam(
            [u(a), y(a, v0), v0 * w(a)],
            [u(b), y(b, v0), v0 * w(b)],
            w((a + b) / 2) * 0.42,
            0.012,
            (i + k) % 2 ? indigo : cream,
            0.95,
          ),
        );
      }
    return { near };
  },
  fan: () => {
    const near = put(
      lathe(
        [
          [0.19, 0],
          [0.18, 0.04],
          [0.03, 0.06],
          [0.022, 0.95],
        ],
        hex('#e6e2da'),
        0.4,
        14,
      ),
      0,
      0,
      0,
    );
    append(near, ball([0, 1.05, -0.07], [0.08, 0.08, 0.1], hex('#4f8cb0'), 0.4, 8));
    for (let k = 0; k < 3; k++)
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * TAU,
          b = ((i + 1) / 20) * TAU,
          r = 0.26 - k * 0.08;
        append(
          near,
          beam(
            [Math.cos(a) * r, 1.05 + Math.sin(a) * r, 0.1],
            [Math.cos(b) * r, 1.05 + Math.sin(b) * r, 0.1],
            0.01,
            0.01,
            hex('#c9ccd0'),
            0.3,
          ),
        );
      }
    return { near };
  },
  jar: () => ({ near: jar(0.85, hex('#a66c42')) }),
};
async function main() {
  await MeshoptSimplifier.ready;
  const t0 = Date.now(),
    prims: PrimDef[] = [],
    crowns: Record<string, number[]> = {},
    lines: string[] = [];
  const add3 = (name: string, p: Parts, ao = true) => {
    const list = [p.near, p.leaves].filter((m): m is Mesh => !!m);
    if (ao && p.near) shade([p.near], occluder(list));
    for (const k of ['near', 'leaves', 'glow'] as const)
      if (p[k]) prims.push({ name: `${name}__${k}`, mesh: p[k]!, mat: { name: k } });
    if (p.crown) crowns[name] = p.crown;
    lines.push(`${name} ${Math.round(list.reduce((n, m) => n + m.idx.length / 3, 0))}`);
  };
  for (const [k, f] of Object.entries(kit)) add3(k, f(), k !== 'hedge');
  await writeGlb('public/models/kit.glb', prims);
  writeFileSync('public/models/kit-leaves.json', JSON.stringify(crowns));
  prims.length = 0;
  for (const [k, m] of Object.entries(bigHouse()))
    prims.push({ name: k, mesh: m, mat: { name: k === 'glow' ? 'glow' : 'near' } });
  for (const k of KIT_KINDS) add3(`item-${k}`, items[k]());
  await writeGlb('public/models/home.glb', prims);
  console.log(lines.join(', '));
  for (const f of ['kit.glb', 'kit-leaves.json', 'home.glb'])
    console.log(f, `${(statSync(`public/models/${f}`).size / 1024).toFixed(0)} KB`);
  console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
void main();
