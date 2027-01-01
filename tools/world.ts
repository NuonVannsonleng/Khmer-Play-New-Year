/** Sculpts the courtyard: house, stall, trees, props. Bakes vertex ambient occlusion and a ground contact map. */
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import {
  type V3,
  add,
  cone,
  cross,
  displace,
  ellipsoid,
  lerp3,
  mix,
  mul,
  noise3,
  norm,
  rng,
  smooth,
  sub,
  union,
} from './lib/sdf';
import { type Mesh, type Rgb, append, emptyMesh, hex, mixRgb, part, recomputeNormals, sweep } from './lib/mesh';
import { kramaPng } from './lib/textures';
import { writeGlb } from './lib/glb';

const R = rng(2027),
  rr = (a: number, b: number) => a + (b - a) * R(),
  TAU = Math.PI * 2;
const jit = (c: Rgb, k = 0.12): Rgb => mul(c, 1 + (R() - 0.5) * 2 * k) as Rgb;
type Xf = (p: V3) => V3;
const xf = (t: V3, yaw = 0, s = 1): Xf => {
  const c = Math.cos(yaw),
    n = Math.sin(yaw);
  return ([x, y, z]) => [(x * c + z * n) * s + t[0], y * s + t[1], (-x * n + z * c) * s + t[2]];
};
const rotN = (f: Xf, n: V3): V3 => norm(sub(f(n), f([0, 0, 0])));
const place = (m: Mesh, f: Xf): Mesh => {
  for (let i = 0; i < m.pos.length; i += 3) {
    const p = f([m.pos[i], m.pos[i + 1], m.pos[i + 2]]),
      n = rotN(f, [m.nor[i], m.nor[i + 1], m.nor[i + 2]]);
    m.pos[i] = p[0];
    m.pos[i + 1] = p[1];
    m.pos[i + 2] = p[2];
    m.nor[i] = n[0];
    m.nor[i + 1] = n[1];
    m.nor[i + 2] = n[2];
  }
  return m;
};
/** Box between two points: width across `side`, thickness across the third axis. */
function beam(a: V3, b: V3, w: number, t: number, c: Rgb, rough = 0.9, up: V3 = [0, 1, 0]): Mesh {
  const T = norm(sub(b, a));
  let N = sub(up, mul(T, T[0] * up[0] + T[1] * up[1] + T[2] * up[2]));
  if (Math.hypot(...N) < 0.05) N = sub([1, 0, 0], mul(T, T[0]));
  N = norm(N);
  const B = cross(T, N),
    m = emptyMesh();
  const corner = (e: V3, x: number, y: number): V3 => add(e, add(mul(B, (x * w) / 2), mul(N, (y * t) / 2)));
  const quad = (p: V3[], n: V3) => {
    const o = m.pos.length / 3;
    for (const q of p) {
      m.pos.push(...q);
      m.nor.push(...n);
      m.col.push(...c, rough);
      m.uv.push(0, 0);
    }
    m.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  quad([corner(a, 1, -1), corner(a, 1, 1), corner(b, 1, 1), corner(b, 1, -1)], B);
  quad([corner(a, -1, 1), corner(a, -1, -1), corner(b, -1, -1), corner(b, -1, 1)], mul(B, -1));
  quad([corner(a, 1, 1), corner(a, -1, 1), corner(b, -1, 1), corner(b, 1, 1)], N);
  quad([corner(a, -1, -1), corner(a, 1, -1), corner(b, 1, -1), corner(b, -1, -1)], mul(N, -1));
  quad([corner(b, 1, 1), corner(b, -1, 1), corner(b, -1, -1), corner(b, 1, -1)], T);
  quad([corner(a, -1, 1), corner(a, 1, 1), corner(a, 1, -1), corner(a, -1, -1)], mul(T, -1));
  return m;
}
const tube = (pts: V3[], r0: number, r1: number, c: Rgb | ((t: number, a: number) => Rgb), rough = 0.85, seg = 8, sides = 8) =>
  sweep(pts, {
    seg,
    sides,
    width: (t) => mix(r0, r1, t),
    thick: (t) => mix(r0, r1, t),
    color: c,
    rough,
    up: [0.123, 0.3, 0.945],
  });
function lathe(prof: [number, number][], c: Rgb | ((y: number) => Rgb), rough: number, n = 22): Mesh {
  const m = emptyMesh();
  prof.forEach(([r, y]) => {
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * TAU;
      m.pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      m.nor.push(Math.cos(a), 0, Math.sin(a));
      m.col.push(...(typeof c === 'function' ? c(y) : c), rough);
      m.uv.push((k / n) * 8, y * 8);
    }
  });
  for (let j = 0; j < prof.length - 1; j++)
    for (let k = 0; k < n; k++) {
      const a = j * (n + 1) + k,
        b = a + n + 1;
      m.idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  recomputeNormals(m, true, 0.3);
  return m;
}
const ball = (c: V3, r: V3, col: Rgb, rough: number, n = 10) => {
  const pr: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI;
    pr.push([Math.max(0.0005, Math.cos(a)), Math.sin(a)]);
  }
  const m = lathe(pr, col, rough, n + 2);
  for (let i = 0; i < m.pos.length; i += 3) {
    m.pos[i] = m.pos[i] * r[0] + c[0];
    m.pos[i + 1] = m.pos[i + 1] * r[1] + c[1];
    m.pos[i + 2] = m.pos[i + 2] * r[2] + c[2];
  }
  recomputeNormals(m);
  return m;
};

const wood = hex('#6d4229'),
  woodD = hex('#4b2c1c'),
  woodL = hex('#94633d'),
  tile = hex('#b4532f'),
  bamboo = hex('#b08a4e'),
  leafG = hex('#4f8a2c');

function house(): { m: Mesh; lantern: V3[] } {
  const m = emptyMesh(),
    W = 5.4,
    Dp = 3.6,
    F = 1.75,
    H = 2.05,
    P = 1.7; // body width, depth, floor height, wall height, porch width
  for (const x of [-W / 2 + 0.15, -0.9, 0.95, W / 2 - 0.1, W / 2 + P - 0.15])
    for (const z of [-Dp / 2 + 0.15, 0, Dp / 2 - 0.15]) {
      append(m, beam([x, 0.1, z], [x, x > W / 2 ? F + H : F, z], 0.2, 0.2, jit(woodD), 0.92, [0, 0, 1]));
      append(m, beam([x, 0, z], [x, 0.18, z], 0.34, 0.34, jit(hex('#a59a8a')), 0.95, [0, 0, 1]));
    }
  for (const z of [-Dp / 2 + 0.15, 0, Dp / 2 - 0.15])
    append(m, beam([-W / 2 - 0.1, F - 0.14, z], [W / 2 + P, F - 0.14, z], 0.14, 0.2, woodD));
  for (let i = 0; i < 24; i++) {
    const z = -Dp / 2 + ((i + 0.5) * Dp) / 24;
    append(m, beam([-W / 2 - 0.12, F, z], [W / 2 + P + 0.05, F, z], Dp / 24 - 0.012, 0.06, jit(woodL, 0.14)));
  }
  const openings: [number, number, number][] = [
    [-1.55, 0.95, 0],
    [0.75, 0.95, 0],
  ]; // windows on the court-facing wall
  const wall = (a: V3, b: V3, win: [number, number, number][], n: V3) => {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]),
      N = Math.round(L / 0.2),
      d = norm(sub(b, a));
    for (let i = 0; i < N; i++) {
      const s = ((i + 0.5) / N) * L,
        c = jit(wood, 0.16),
        p = add(a, mul(d, s)),
        w = L / N - 0.01,
        hit = win.find((o) => Math.abs(s - L / 2 - o[0]) < o[1] / 2);
      const pl = (y0: number, y1: number) => append(m, beam(add(p, [0, y0, 0]), add(p, [0, y1, 0]), w, 0.05, c, 0.92, n));
      if (hit) {
        pl(0, 0.62);
        pl(1.68, H);
      } else pl(0, H);
      if (!hit && i % 1 === 0)
        append(
          m,
          beam(
            add(add(p, mul(d, w / 2)), [n[0] * 0.03, 0, n[2] * 0.03]),
            add(add(p, mul(d, w / 2)), [n[0] * 0.03, H, n[2] * 0.03]),
            0.028,
            0.02,
            mul(c, 0.72) as Rgb,
            0.92,
            n,
          ),
        );
    }
  };
  wall([-W / 2, F, Dp / 2], [W / 2, F, Dp / 2], openings, [0, 0, 1]);
  wall([-W / 2, F, -Dp / 2], [-W / 2, F, Dp / 2], [], [-1, 0, 0]);
  wall([W / 2, F, -Dp / 2], [W / 2, F, Dp / 2], [[0.1, 0.9, 1]], [1, 0, 0]);
  wall([-W / 2, F, -Dp / 2], [W / 2, F, -Dp / 2], [], [0, 0, -1]);
  append(m, beam([-W / 2 + 0.06, F + 1, 0], [W / 2 - 0.06, F + 1, 0], Dp - 0.2, 0.02, hex('#1a1210'))); // dark interior so windows read as depth
  for (const [x, w] of openings) {
    const z = Dp / 2 + 0.05;
    for (const sx of [-1, 1]) {
      const hx = x + (sx * w) / 2,
        ang = 0.62,
        tip: V3 = [hx + sx * 0.44 * Math.cos(ang), 0, z + 0.44 * Math.sin(ang)];
      const mid: V3 = [(hx + tip[0]) / 2, 0, (z + tip[2]) / 2],
        n = norm([-Math.sin(ang) * sx, 0, Math.cos(ang)]);
      append(m, beam([mid[0], F + 0.62, mid[2]], [mid[0], F + 1.68, mid[2]], 0.44, 0.035, jit(woodL, 0.08), 0.9, n));
      for (let k = 0; k < 7; k++)
        append(
          m,
          beam(
            [mid[0], F + 0.72 + k * 0.135, mid[2]],
            [mid[0], F + 0.79 + k * 0.135, mid[2]],
            0.34,
            0.06,
            jit(wood, 0.1),
            0.9,
            n,
          ),
        );
    }
    for (const y of [0.6, 1.7]) append(m, beam([x - w / 2 - 0.08, F + y, z], [x + w / 2 + 0.08, F + y, z], 0.1, 0.08, woodD));
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1;
      append(
        m,
        sweep(
          [
            [x + s * 0.2, F + 1.66, z - 0.12],
            [x + s * 0.24, F + 1.3, z - 0.1],
            [x + s * 0.34, F + 1.05, z - 0.09],
            [x + s * 0.3, F + 0.68, z - 0.1],
          ],
          {
            seg: 8,
            sides: 10,
            width: (t) => 0.2 - 0.09 * Math.sin(t * Math.PI),
            thick: () => 0.025,
            ridges: 5,
            ridgeDepth: 0.2,
            up: [0, 0, 1],
            color: hex('#eee4d2'),
            rough: 0.95,
          },
        ),
      );
    }
  }
  // porch rail and door
  const rail = (a: V3, b: V3) => {
    append(m, beam(add(a, [0, 0.82, 0]), add(b, [0, 0.82, 0]), 0.09, 0.07, woodL));
    append(m, beam(add(a, [0, 0.12, 0]), add(b, [0, 0.12, 0]), 0.07, 0.06, woodD));
    const L = Math.hypot(...sub(b, a)),
      N = Math.round(L / 0.17);
    for (let i = 0; i <= N; i++) {
      const p = lerp3(a, b, i / N);
      append(m, lathePost(p, 0.7));
    }
  };
  const lathePost = (p: V3, h: number): Mesh =>
    place(
      lathe(
        [
          [0.02, 0.1],
          [0.024, 0.2],
          [0.034, 0.32],
          [0.018, 0.42],
          [0.034, 0.55],
          [0.022, h],
          [0.022, h + 0.1],
        ],
        jit(wood, 0.08),
        0.9,
        7,
      ),
      xf(p),
    );
  rail([W / 2 + P - 0.1, F, -Dp / 2 + 0.1], [W / 2 + P - 0.1, F, Dp / 2 - 0.1]);
  rail([W / 2 + 0.05, F, -Dp / 2 + 0.1], [W / 2 + P - 0.1, F, -Dp / 2 + 0.1]);
  // stairs off the porch toward the court
  const sx0 = W / 2 + 0.18,
    sx1 = W / 2 + P - 0.22,
    run = 2.3,
    steps = 8;
  for (let i = 0; i < steps; i++) {
    const t = (i + 1) / (steps + 1),
      y = F * (1 - t),
      z = Dp / 2 + run * t;
    append(m, beam([sx0, y, z], [sx1, y, z], 0.3, 0.055, jit(woodL, 0.14)));
  }
  for (const x of [sx0 - 0.03, sx1 + 0.03]) {
    append(m, beam([x, F - 0.06, Dp / 2 - 0.02], [x, -0.02, Dp / 2 + run + 0.06], 0.08, 0.26, woodD));
    append(m, beam([x, F + 0.86, Dp / 2], [x, 0.86, Dp / 2 + run], 0.08, 0.08, woodL));
    append(m, beam([x, 0, Dp / 2 + run], [x, 1.02, Dp / 2 + run], 0.13, 0.13, woodD, 0.9, [0, 0, 1]));
    append(m, place(ball([0, 0, 0], [0.085, 0.085, 0.085], woodL, 0.8, 8), xf([x, 1.08, Dp / 2 + run])));
    for (let i = 1; i < 11; i++) {
      const t = i / 11;
      append(
        m,
        beam(
          [x, F * (1 - t) + 0.02, Dp / 2 + run * t],
          [x, F * (1 - t) + 0.86 - 0.86 * 0 * t, Dp / 2 + run * t],
          0.045,
          0.045,
          jit(wood),
          0.9,
          [0, 0, 1],
        ),
      );
    }
  }
  // tiled gable roof over the body plus a lower porch roof
  const roof = (x0: number, x1: number, zc: number, half: number, yE: number, yR: number, curve: number) => {
    for (const s of [-1, 1]) {
      const rows = 17,
        cols = Math.round((x1 - x0) * 10),
        g = emptyMesh();
      const pt = (u: number, v: number): V3 => {
        const z = zc + s * half * (1 - v),
          y = mix(yE, yR, v) - Math.sin(v * Math.PI) * curve;
        return [mix(x0, x1, u), y, z];
      };
      for (let r = 0; r < rows; r++) {
        const v0 = r / rows,
          v1 = (r + 1.28) / rows;
        for (let c = 0; c < cols; c++) {
          const u0 = c / cols,
            u1 = (c + 0.94) / cols,
            off = (r % 2) * 0.5;
          const ua = Math.min(1, u0 + off / cols),
            ub = Math.min(1, u1 + off / cols);
          if (ub - ua < 0.002) continue;
          const col = jit(mixRgb(tile, hex('#7c3a24'), R() * 0.45), 0.13);
          const A = pt(ua, v0),
            B = pt(ub, v0),
            C = pt(ub, Math.min(1, v1)),
            E = pt(ua, Math.min(1, v1)),
            M0 = lerp3(A, B, 0.5),
            M1 = lerp3(E, C, 0.5);
          const b = g.pos.length / 3,
            lift = 0.05;
          const vs: V3[] = [
            add(A, [0, lift, 0]),
            add(M0, [0, lift + 0.03, s * 0.03]),
            add(B, [0, lift, 0]),
            C,
            add(M1, [0, 0.02, 0]),
            E,
            A,
            M0,
            B,
          ];
          for (const p of vs) {
            g.pos.push(...p);
            g.nor.push(0, 1, 0);
            g.col.push(...col, 0.78);
            g.uv.push(0, 0);
          }
          const T = (a: number, q: number, d: number) =>
            s > 0 ? g.idx.push(b + a, b + q, b + d) : g.idx.push(b + a, b + d, b + q);
          T(0, 1, 4);
          T(0, 4, 5);
          T(1, 2, 3);
          T(1, 3, 4);
          T(6, 7, 1);
          T(6, 1, 0);
          T(7, 8, 2);
          T(7, 2, 1);
        }
      }
      recomputeNormals(g, false);
      append(m, g);
      append(m, beam(add(pt(0, 0), [0, -0.1, 0]), add(pt(1, 0), [0, -0.1, 0]), 0.05, 0.16, wood, 0.9, [0, 1, 0])); // fascia, then a scalloped valance
      const teeth = Math.round((x1 - x0) / 0.16);
      for (let i = 0; i < teeth; i++) {
        const a = pt((i + 0.5) / teeth, 0);
        append(m, beam(add(a, [0, -0.17, s * 0.03]), add(a, [0, -0.29, s * 0.03]), 0.075, 0.02, woodL, 0.9, [0, 0, 1]));
        append(m, beam(add(a, [0.08, -0.17, s * 0.03]), add(a, [0.08, -0.235, s * 0.03]), 0.06, 0.02, woodL, 0.9, [0, 0, 1]));
      }
      append(m, beam(add(pt(0, 0), [-0.03, -0.02, 0]), add(pt(0, 1), [-0.03, 0.02, 0]), 0.06, 0.2, wood));
      append(m, beam(add(pt(1, 0), [0.03, -0.02, 0]), add(pt(1, 1), [0.03, 0.02, 0]), 0.06, 0.2, wood));
      for (const [u, d] of [
        [0, -1],
        [1, 1],
      ] as const) {
        const e = pt(u, 0);
        append(
          m,
          sweep(
            [
              add(e, [0, 0.02, -s * 0.15]),
              add(e, [d * 0.03, 0.03, s * 0.08]),
              add(e, [d * 0.05, 0.12, s * 0.24]),
              add(e, [d * 0.03, 0.3, s * 0.27]),
            ],
            {
              seg: 8,
              sides: 6,
              width: (t) => 0.05 * (1 - t * 0.75),
              thick: (t) => 0.07 * (1 - t * 0.75),
              color: wood,
              rough: 0.85,
            },
          ),
        );
      }
    }
    append(m, beam([x0 - 0.04, yR + 0.06, zc], [x1 + 0.04, yR + 0.06, zc], 0.2, 0.12, mul(tile, 0.85) as Rgb, 0.85));
    for (const [x, d] of [
      [x0, -1],
      [x1, 1],
    ] as const)
      append(
        m,
        sweep(
          [
            [x - d * 0.25, yR + 0.1, zc],
            [x + d * 0.06, yR + 0.14, zc],
            [x + d * 0.24, yR + 0.34, zc],
            [x + d * 0.2, yR + 0.68, zc],
            [x + d * 0.3, yR + 0.86, zc],
          ],
          {
            seg: 12,
            sides: 7,
            width: (t) => 0.06 * (1 - t * 0.8),
            thick: (t) => 0.1 * (1 - t * 0.8),
            up: [0, 0, 1],
            color: wood,
            rough: 0.8,
          },
        ),
      );
  };
  const eave = F + H;
  roof(-W / 2 - 0.45, W / 2 + 0.35, 0, Dp / 2 + 0.75, eave - 0.12, eave + 1.75, 0.16);
  roof(W / 2 + 0.2, W / 2 + P + 0.45, 0, Dp / 2 + 0.45, eave - 0.28, eave + 0.95, 0.1);
  for (const x of [-W / 2, W / 2]) {
    const N = 14;
    for (let i = 0; i < N; i++) {
      const z = -Dp / 2 + ((i + 0.5) * Dp) / N,
        h = 1.75 * (1 - Math.abs(z) / (Dp / 2 + 0.75)) - 0.1;
      append(m, beam([x, eave, z], [x, eave + Math.max(0.1, h), z], Dp / N - 0.01, 0.05, jit(wood, 0.16), 0.92, [1, 0, 0]));
    }
  }
  // flower baskets on the porch
  for (const z of [0.6, 1.5]) {
    const o: V3 = [W / 2 + P - 0.1, eave - 0.62, z - 0.2];
    append(
      m,
      place(
        lathe(
          [
            [0.02, -0.16],
            [0.13, -0.12],
            [0.17, 0.02],
            [0.14, 0.02],
          ],
          bamboo,
          0.95,
          12,
        ),
        xf(o),
      ),
    );
    append(m, tube([add(o, [0, 0.0, 0]), add(o, [0, 0.55, 0])], 0.008, 0.008, woodD, 0.9, 2, 4));
    for (let i = 0; i < 26; i++) {
      const a = R() * TAU,
        r = R() * 0.22,
        q: V3 = [o[0] + Math.cos(a) * r, o[1] + 0.06 + R() * 0.16 - r * 0.5, o[2] + Math.sin(a) * r];
      append(m, ball(q, [0.045, 0.03, 0.045], i % 3 ? jit(leafG) : jit(hex(i % 2 ? '#d9517f' : '#e88aa5')), 0.8, 4));
    }
  }
  return { m, lantern: [[W / 2 + P / 2, eave - 0.55, Dp / 2 + 0.25]] };
}

function stall(): { m: Mesh; cloth: Mesh } {
  const m = emptyMesh(),
    cloth = emptyMesh(),
    W = 2.9,
    Dp = 1.5;
  for (const [x, z, h] of [
    [-W / 2, Dp / 2, 2.15],
    [W / 2, Dp / 2, 2.15],
    [-W / 2, -Dp / 2, 2.55],
    [W / 2, -Dp / 2, 2.55],
  ])
    append(
      m,
      tube(
        [
          [x, 0, z],
          [x + 0.02, h / 2, z],
          [x, h, z],
        ],
        0.05,
        0.042,
        jit(woodL),
        0.9,
        6,
        7,
      ),
    );
  const awn = emptyMesh(),
    nu = 22,
    nv = 12;
  for (let v = 0; v <= nv; v++)
    for (let u = 0; u <= nu; u++) {
      const s = u / nu,
        t = v / nv,
        x = mix(-W / 2 - 0.35, W / 2 + 0.35, s),
        z = mix(-Dp / 2 - 0.3, Dp / 2 + 0.55, t),
        y =
          mix(2.62, 2.02, t) -
          Math.sin(s * Math.PI * 1) * 0.05 * Math.sin(t * Math.PI) -
          Math.abs(Math.sin(s * Math.PI * 3)) * 0.05 * t;
      awn.pos.push(x, y, z);
      awn.nor.push(0, 1, 0);
      awn.col.push(...jit(mixRgb(hex('#c9a06a'), hex('#a97c47'), 0.5 + 0.5 * noise3(x * 3, z * 9, 0)), 0.05), 0.95);
      awn.uv.push(s * 10, t * 5);
    }
  for (let v = 0; v < nv; v++)
    for (let u = 0; u < nu; u++) {
      const a = v * (nu + 1) + u,
        b = a + nu + 1;
      awn.idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const under: Mesh = {
    ...awn,
    pos: awn.pos.map((p, i) => (i % 3 === 1 ? p - 0.03 : p)),
    nor: [...awn.nor],
    col: awn.col.map((c, i) => (i % 4 === 3 ? c : c * 0.7)),
    uv: [...awn.uv],
    idx: [],
  };
  for (let i = 0; i < awn.idx.length; i += 3) under.idx.push(awn.idx[i], awn.idx[i + 2], awn.idx[i + 1]);
  recomputeNormals(awn);
  recomputeNormals(under);
  append(m, awn);
  append(m, under);
  for (let i = 0; i <= 5; i++) {
    const x = mix(-W / 2 - 0.3, W / 2 + 0.3, i / 5);
    append(
      m,
      tube(
        [
          [x, 2.58, -Dp / 2 - 0.25],
          [x, 2.0, Dp / 2 + 0.5],
        ],
        0.022,
        0.022,
        bamboo,
        0.9,
        2,
        5,
      ),
    );
  }
  append(
    m,
    tube(
      [
        [-W / 2 - 0.35, 2.06, Dp / 2 + 0.3],
        [W / 2 + 0.35, 2.06, Dp / 2 + 0.3],
      ],
      0.03,
      0.03,
      bamboo,
      0.9,
      2,
      6,
    ),
  );
  append(m, beam([-W / 2 + 0.1, 0.92, 0.25], [W / 2 - 0.1, 0.92, 0.25], 0.85, 0.06, woodL));
  for (let i = 0; i < 13; i++) {
    const x = mix(-W / 2 + 0.18, W / 2 - 0.18, i / 12);
    append(m, beam([x, 0, 0.6], [x, 0.9, 0.6], 0.2, 0.03, jit(wood, 0.16), 0.92, [0, 0, 1]));
  }
  const cw = W - 0.5;
  for (let pass = 0; pass < 1; pass++) {
    const n = 26,
      g = emptyMesh(),
      prof: [number, number][] = [
        [0.955, -0.12],
        [0.958, 0.6],
        [0.945, 0.685],
        [0.82, 0.71],
        [0.62, 0.72],
        [0.46, 0.725],
      ];
    prof.forEach(([y, z], j) => {
      for (let i = 0; i <= n; i++) {
        const s = i / n,
          wv = j > 2 ? Math.sin(s * 42) * 0.014 * (j - 2) : 0;
        g.pos.push(mix(-cw / 2, cw / 2, s), y, z + wv);
        g.nor.push(0, 0, 1);
        g.col.push(1, 1, 1, 0.95);
        g.uv.push(s * 22, [0, 7, 7.8, 9.2, 11.2, 12.8][j]);
      }
    });
    for (let j = 0; j < prof.length - 1; j++)
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i,
          b = a + n + 1;
        g.idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    recomputeNormals(g);
    append(cloth, g);
  }
  for (const [x, c] of [
    [-0.85, '#e58a2b'],
    [-0.42, '#d8572f'],
    [0.02, '#e9c34d'],
  ] as const) {
    append(
      m,
      place(
        lathe(
          [
            [0.001, 0],
            [0.13, 0],
            [0.135, 0.02],
            [0.135, 0.22],
            [0.13, 0.225],
            [0.001, 0.225],
          ],
          hex(c),
          0.14,
          16,
        ),
        xf([x, 0.965, 0.22]),
      ),
    );
    append(
      m,
      place(
        lathe(
          [
            [0.139, 0.22],
            [0.139, 0.34],
            [0.12, 0.37],
            [0.125, 0.39],
            [0.09, 0.43],
            [0.02, 0.44],
            [0.022, 0.47],
            [0.001, 0.48],
          ],
          hex('#d9e4e2'),
          0.1,
          16,
        ),
        xf([x, 0.965, 0.22]),
      ),
    );
  }
  for (let i = 0; i < 6; i++)
    append(
      m,
      place(
        lathe(
          [
            [0.001, 0],
            [0.034, 0],
            [0.042, 0.11],
            [0.036, 0.11],
            [0.03, 0.02],
            [0.001, 0.02],
          ],
          jit(hex('#e6d5b0')),
          0.5,
          10,
        ),
        xf([0.42 + (i % 3) * 0.12, 0.965, 0.12 + Math.floor(i / 3) * 0.14]),
      ),
    );
  for (let i = 0; i < 5; i++)
    append(
      m,
      ball(
        [0.95 + (i % 3) * 0.13 - 0.05, 1.03 + (i > 2 ? 0.1 : 0), 0.2 + (i % 2) * 0.13],
        [0.07, 0.064, 0.07],
        jit(hex('#d9952f')),
        0.6,
        7,
      ),
    );
  return { m, cloth };
}
const jar = (s: number, c: Rgb) => {
  const m = lathe(
    (
      [
        [0.001, 0],
        [0.22, 0],
        [0.27, 0.05],
        [0.37, 0.28],
        [0.4, 0.46],
        [0.36, 0.64],
        [0.25, 0.75],
        [0.235, 0.79],
        [0.275, 0.83],
        [0.27, 0.86],
        [0.215, 0.85],
        [0.2, 0.78],
        [0.18, 0.6],
        [0.001, 0.58],
      ] as [number, number][]
    ).map(([r, y]) => [r * s, y * s]),
    (y) =>
      mixRgb(
        c,
        mul(c, 0.66) as Rgb,
        smooth(0.1, 0.9, Math.abs((((y / s) * 5) % 1) - 0.5) * 1.2) * 0.35 + (y / s > 0.75 ? 0.2 : 0),
      ),
    0.62,
    26,
  );
  return m;
};
const coconut = (c: V3, s = 1) => {
  const m = ball([0, 0, 0], [0.115 * s, 0.125 * s, 0.115 * s], jit(hex('#7fa03c'), 0.14), 0.55, 9);
  append(m, ball([0, 0.118 * s, 0], [0.03, 0.02, 0.03], hex('#8a6a3a'), 0.9, 4));
  return place(m, xf(c, R() * 6));
};
const basket = (c: V3, r: number, h: number) =>
  place(
    lathe(
      [
        [0.001, 0.01],
        [r * 0.72, 0],
        [r * 0.9, h * 0.5],
        [r, h],
        [r * 1.04, h * 1.04],
        [r * 0.94, h * 1.02],
        [r * 0.84, h * 0.5],
        [0.001, h * 0.4],
      ],
      (y) => mul(bamboo, 0.85 + 0.25 * Math.sin(y * 190)) as Rgb,
      0.95,
      18,
    ),
    xf(c),
  );

function bicycle(): Mesh {
  const m = emptyMesh(),
    blue = hex('#3b7fb0'),
    steel = hex('#b9bcc0'),
    blk = hex('#1e1c1d'),
    r = 0.335,
    A: V3 = [-0.53, r, 0],
    B: V3 = [0.53, r, 0];
  for (const c of [A, B]) {
    const ring = (rad: number, th: number, col: Rgb, ro: number) => {
      const p: V3[] = [];
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * TAU;
        p.push(add(c, [Math.cos(a) * rad, Math.sin(a) * rad, 0]));
      }
      append(
        m,
        sweep(p, { seg: 30, sides: 6, width: () => th, thick: () => th, up: [0, 0, 1], color: col, rough: ro, cap: false }),
      );
    };
    ring(r - 0.014, 0.016, blk, 0.8);
    ring(r - 0.037, 0.008, steel, 0.35);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU;
      append(
        m,
        tube(
          [
            add(c, [Math.cos(a + 0.3) * 0.02, Math.sin(a + 0.3) * 0.02, i % 2 ? 0.02 : -0.02]),
            add(c, [Math.cos(a) * (r - 0.04), Math.sin(a) * (r - 0.04), 0]),
          ],
          0.0022,
          0.0022,
          steel,
          0.4,
          1,
          3,
        ),
      );
    }
    append(m, ball(c, [0.03, 0.03, 0.045], steel, 0.35, 6));
    const f: V3[] = [];
    for (let i = 0; i <= 8; i++) {
      const a = mix(0.35, 2.4, i / 8);
      f.push(add(c, [Math.cos(a) * (r + 0.03), Math.sin(a) * (r + 0.03), 0]));
    }
    append(
      m,
      sweep(f, {
        seg: 12,
        sides: 6,
        width: () => 0.034,
        thick: () => 0.006,
        up: (_t, p) => norm(sub(p, c)),
        color: blue,
        rough: 0.35,
      }),
    );
  }
  const bb: V3 = [-0.08, 0.3, 0],
    seat: V3 = [-0.24, 0.8, 0],
    head: V3 = [0.36, 0.86, 0],
    head2: V3 = [0.39, 0.66, 0];
  for (const [p, q, w] of [
    [bb, seat, 0.017],
    [bb, head2, 0.02],
    [lerp3(bb, seat, 0.55), head, 0.016],
    [A, bb, 0.012],
    [A, lerp3(bb, seat, 0.9), 0.01],
    [head2, B, 0.015],
    [head, head2, 0.022],
  ] as [V3, V3, number][])
    append(m, tube([p, q], w, w, blue, 0.35, 2, 7));
  append(
    m,
    sweep(
      [
        [-0.37, 0.87, 0],
        [-0.25, 0.885, 0],
        [-0.1, 0.87, 0],
      ],
      { seg: 8, sides: 8, width: (t) => mix(0.095, 0.03, t), thick: () => 0.03, color: blk, rough: 0.7 },
    ),
  );
  append(m, tube([head, [0.34, 0.98, 0]], 0.014, 0.014, steel, 0.35, 2, 6));
  append(
    m,
    sweep(
      [
        [0.2, 0.99, 0.28],
        [0.34, 1.02, 0.2],
        [0.37, 0.98, 0],
        [0.34, 1.02, -0.2],
        [0.2, 0.99, -0.28],
      ],
      { seg: 14, sides: 6, width: () => 0.012, thick: () => 0.012, color: steel, rough: 0.35 },
    ),
  );
  for (const s of [1, -1])
    append(
      m,
      tube(
        [
          [0.2, 0.99, s * 0.28],
          [0.1, 0.985, s * 0.29],
        ],
        0.018,
        0.018,
        blk,
        0.8,
        2,
        6,
      ),
    );
  append(
    m,
    place(
      lathe(
        [
          [0.001, 0],
          [0.12, 0],
          [0.16, 0.2],
          [0.15, 0.2],
          [0.11, 0.02],
          [0.001, 0.02],
        ],
        bamboo,
        0.95,
        14,
      ),
      xf([0.56, 0.78, 0]),
    ),
  );
  append(m, ball(bb, [0.075, 0.075, 0.012], steel, 0.4, 8));
  for (const s of [1, -1]) {
    append(m, tube([add(bb, [0, 0, s * 0.03]), add(bb, [s * 0.12, -s * 0.1, s * 0.05])], 0.009, 0.009, steel, 0.4, 1, 5));
    append(m, beam(add(bb, [s * 0.12, -s * 0.1, s * 0.04]), add(bb, [s * 0.12, -s * 0.1, s * 0.12]), 0.08, 0.02, blk));
  }
  append(
    m,
    tube(
      [
        [-0.1, 0.3, 0.05],
        [-0.22, 0.01, 0.16],
      ],
      0.009,
      0.009,
      steel,
      0.4,
      1,
      5,
    ),
  );
  return m;
}
interface Canopy {
  p: V3;
  r: number;
}
function mangoTree(seed: number, scale: number): { m: Mesh; canopy: Canopy[] } {
  const Q = rng(seed),
    bark = hex('#6f5340'),
    tips: V3[] = [],
    cones: ReturnType<typeof cone>[] = [];
  const grow = (a: V3, d: V3, L: number, r: number, depth: number) => {
    const b = add(a, mul(d, L));
    cones.push(cone(a, b, r, r * 0.66));
    if (depth === 0) {
      tips.push(b);
      return;
    }
    const n = depth > 1 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const an = (i / n) * TAU + Q() * 1.5,
        sp = 0.55 + Q() * 0.35;
      grow(
        b,
        norm(add(d, [Math.cos(an) * sp, 0.12 + Q() * 0.2, Math.sin(an) * sp])),
        L * (0.72 + Q() * 0.16),
        r * 0.66,
        depth - 1,
      );
    }
    if (depth === 2) tips.push(b);
  };
  grow([0, 0.05, 0], norm([0.06, 1, 0.04]), 1.5, 0.3, 3);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.4;
    cones.push(cone([0, 0.35, 0], [Math.cos(a) * 0.55, -0.05, Math.sin(a) * 0.55], 0.2, 0.07));
  }
  const f = displace(union(0.14, ...cones), (x, y, z) => noise3(x * 7, y * 2.2, z * 7) * 0.035);
  const m = part(
    f,
    [-3.4, -0.02, -3.4],
    [3.4, 5.2, 3.4],
    0.055,
    (p, n) => mul(bark, 0.85 + 0.25 * noise3(p[0] * 9, p[1] * 2, p[2] * 9) + 0.1 * n[1]) as Rgb,
    0.95,
    3400,
  );
  const canopy: Canopy[] = tips.map((t) => ({ p: add(t, [0, 0.25, 0]), r: 0.78 + Q() * 0.35 }));
  canopy.push({ p: [0, 4.7, 0], r: 1.25 });
  for (let i = 0; i < 16; i++) {
    const t = tips[Math.floor(Q() * tips.length)],
      a = Q() * TAU,
      p: V3 = [t[0] + Math.cos(a) * 0.55, t[1] - 0.35 - Q() * 0.3, t[2] + Math.sin(a) * 0.55];
    append(m, tube([add(p, [0, 0.45, 0]), add(p, [0, 0.08, 0])], 0.008, 0.006, hex('#7c8a44'), 0.9, 2, 4));
    append(m, ball(p, [0.06, 0.095, 0.052], jit(mixRgb(hex('#7da23c'), hex('#d8a63a'), Q() * 0.5)), 0.5, 7));
  }
  return { m: place(m, xf([0, 0, 0], 0, scale)), canopy: canopy.map((c) => ({ p: mul(c.p, scale), r: c.r * scale })) };
}
function sugarPalm(h: number, seed: number): Mesh {
  const Q = rng(seed),
    m = emptyMesh(),
    bark = hex('#6a5b4b'),
    lean = (Q() - 0.5) * 0.5;
  append(
    m,
    sweep(
      [
        [0, 0, 0],
        [lean * 0.3, h * 0.35, 0.05],
        [lean * 0.7, h * 0.7, 0.03],
        [lean, h, 0],
      ],
      {
        seg: 26,
        sides: 10,
        width: (t) => 0.2 + 0.06 * Math.exp(-t * 14) - 0.045 * t + 0.022 * Math.sin(t * 82),
        thick: (t) => 0.2 + 0.06 * Math.exp(-t * 14) - 0.045 * t + 0.022 * Math.sin(t * 82),
        up: [0, 0, 1],
        color: (t) => mul(bark, 0.8 + 0.25 * Math.sin(t * 82) + 0.1) as Rgb,
        rough: 0.95,
      },
    ),
  );
  const top: V3 = [lean, h, 0];
  for (let i = 0; i < 30; i++) {
    const el = mix(-0.75, 1.3, Math.pow(i / 29, 0.85)),
      az = i * 2.39996 + Q() * 0.3,
      d = norm([Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)]),
      stem = 0.75 + Q() * 0.25,
      c = add(top, mul(d, stem)),
      dry = el < -0.5;
    append(
      m,
      tube([add(top, mul(d, 0.1)), add(top, add(mul(d, stem * 0.6), [0, 0.03, 0])), c], 0.03, 0.014, hex('#8a8a4a'), 0.9, 3, 4),
    );
    const side = norm(cross(d, [0, 1, 0.01])),
      nrm = norm(cross(side, d)),
      N = 19,
      L = 0.72 + Q() * 0.15,
      col = dry ? hex('#8d7440') : jit(mixRgb(hex('#54803a'), hex('#33602c'), 0.5 - el * 0.3), 0.12); // fan leaf: pleated blades around a hub
    for (let k = 0; k < N; k++) {
      const a = mix(-2.15, 2.15, k / (N - 1)),
        dir = norm(add(add(mul(d, Math.cos(a)), mul(side, Math.sin(a))), mul(nrm, -0.16 - 0.1 * Math.abs(a)))),
        pl = k % 2 ? 0.035 : -0.035,
        w = norm(cross(dir, nrm)),
        b = m.pos.length / 3,
        mid = add(add(c, mul(dir, L * 0.62)), mul(nrm, pl)),
        tip = add(add(c, mul(dir, L)), [0, -0.1, 0]);
      for (const [p, q] of [
        [c, 0.6],
        [add(mid, mul(w, 0.062)), 0.95],
        [add(mid, mul(w, -0.062)), 0.95],
        [tip, 1.15],
      ] as [V3, number][]) {
        m.pos.push(...p);
        m.nor.push(...norm(add(nrm, mul(w, pl * 6))));
        m.col.push(...(mul(col, q) as Rgb), 0.7);
        m.uv.push(0, 0);
      }
      m.idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    append(
      m,
      ball(add(top, [Math.cos(a) * 0.26, -0.22 - (i % 3) * 0.09, Math.sin(a) * 0.26]), [0.1, 0.095, 0.1], hex('#3a2c2a'), 0.5, 6),
    );
  }
  return m;
}
function banana(seed: number, s: number): Mesh {
  const Q = rng(seed),
    m = emptyMesh();
  append(
    m,
    tube(
      [
        [0, 0, 0],
        [0.03, 0.7 * s, 0],
        [0, 1.35 * s, 0],
      ],
      0.1 * s,
      0.06 * s,
      (t) => mixRgb(hex('#8d7a44'), hex('#7ea145'), t),
      0.7,
      6,
      9,
    ),
  );
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4 + Q(),
      up = mix(1.35, 0.35, i / 7),
      L = (1.35 + Q() * 0.45) * s,
      d: V3 = [Math.cos(a), 0, Math.sin(a)],
      b: V3 = [0, 1.3 * s, 0],
      pts: V3[] = [
        b,
        add(b, add(mul(d, L * 0.25), [0, L * 0.42 * up, 0])),
        add(b, add(mul(d, L * 0.62), [0, L * 0.55 * up, 0])),
        add(b, add(mul(d, L * 0.95), [0, L * (0.55 * up - 0.28), 0])),
      ],
      side = norm(cross(d, [0, 1, 0])),
      g = emptyMesh(),
      N = 14,
      c0 = jit(hex('#6fa23a'), 0.12);
    const sp = (t: number) => {
      const u = t * 3,
        j = Math.min(2, Math.floor(u)),
        f = u - j;
      return lerp3(lerp3(pts[j], pts[j + 1], f), lerp3(pts[Math.max(0, j - 1)], pts[Math.min(3, j + 2)], f), 0.1);
    };
    for (let k = 0; k <= N; k++) {
      const t = k / N,
        p = sp(t),
        w = 0.235 * s * Math.sin(Math.PI * Math.min(1, smooth(0.14, 1.02, t) * 0.94 + 0.03)) * (t < 0.16 ? 0.14 : 1) + 0.008,
        tear = k % 4 === 2 ? 0.8 : 1;
      for (const u of [-1, -0.5, 0, 0.5, 1]) {
        g.pos.push(...add(p, add(mul(side, u * w * tear), [0, -Math.abs(u) * w * 0.34 + (u === 0 ? -0.012 : 0), 0])));
        g.nor.push(0, 1, 0);
        g.col.push(...((u === 0 ? hex('#b3c46a') : mul(c0, 0.82 + 0.2 * Math.abs(u) + 0.08 * Math.sin(k * 2.4))) as Rgb), 0.55);
        g.uv.push(0, 0);
      }
    }
    for (let k = 0; k < N; k++)
      for (let u = 0; u < 4; u++) {
        const q = k * 5 + u;
        g.idx.push(q, q + 1, q + 5, q + 1, q + 6, q + 5);
      }
    recomputeNormals(g);
    append(m, g);
  }
  return m;
}
function starLantern(r: number): Mesh {
  const m = emptyMesh(),
    cols = ['#d8403a', '#f0c24a', '#2f7fb5', '#3f9c62', '#d9517f'];
  const pt = (i: number): V3 => {
    const a = Math.PI / 2 + (i * Math.PI) / 5,
      R2 = i % 2 ? r * 0.42 : r;
    return [Math.cos(a) * R2, Math.sin(a) * R2, 0];
  };
  for (let i = 0; i < 10; i++)
    for (const s of [1, -1]) {
      const c: V3 = [0, 0, s * r * 0.3],
        a = pt(i),
        b = pt((i + 1) % 10),
        o = m.pos.length / 3,
        n = norm(mul(cross(sub(a, c), sub(b, c)), s));
      for (const p of [c, a, b]) {
        m.pos.push(...p);
        m.nor.push(...n);
        m.col.push(...hex(cols[Math.floor(((i + 1) % 10) / 2)]), 0.6);
        m.uv.push(0, 0);
      }
      if (s > 0) m.idx.push(o, o + 1, o + 2);
      else m.idx.push(o, o + 2, o + 1);
    }
  for (let k = -2; k <= 2; k++)
    append(
      m,
      sweep(
        [
          [k * r * 0.07, -r * 0.45, 0],
          [k * r * 0.1, -r * 1.1, 0.01],
          [k * r * 0.12, -r * 1.75, 0],
        ],
        { seg: 5, sides: 4, width: () => r * 0.035, thick: () => 0.003, up: [0, 0, 1], color: hex(cols[k + 2]), rough: 0.8 },
      ),
    );
  return m;
}
function bush(Q: () => number, r: number, flower: Rgb | null): Mesh {
  const m = emptyMesh();
  for (let i = 0; i < 70; i++) {
    const a = Q() * TAU,
      e = Q() * 1.35,
      d: V3 = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)],
      p = mul(d, r * (0.55 + Q() * 0.45)),
      L = 0.15 + Q() * 0.09,
      side = norm(cross(d, [0.1, 1, 0.2])),
      col = jit(mixRgb(hex('#3f7a2b'), hex('#86b04a'), Q() * smooth(0, 1, e)), 0.1),
      b = m.pos.length / 3;
    for (const [q, n] of [
      [p, 0.7],
      [add(p, add(mul(d, L * 0.5), mul(side, L * 0.26))), 1],
      [add(p, add(mul(d, L * 0.5), mul(side, -L * 0.26))), 1],
      [add(p, add(mul(d, L), [0, -L * 0.2, 0])), 1.1],
    ] as [V3, number][]) {
      m.pos.push(...q);
      m.nor.push(...norm(add(d, [0, 0.5, 0])));
      m.col.push(...(mul(col, n) as Rgb), 0.6);
      m.uv.push(0, 0);
    }
    m.idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }
  if (flower)
    for (let i = 0; i < 9; i++) {
      const a = Q() * TAU,
        e = 0.4 + Q() * 0.9,
        c = mul([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)] as V3, r * 1.05);
      for (let k = 0; k < 7; k++)
        append(
          m,
          ball(
            add(c, [(Q() - 0.5) * 0.1, (Q() - 0.5) * 0.08, (Q() - 0.5) * 0.1]),
            [0.026, 0.02, 0.026],
            jit(flower, 0.14),
            0.7,
            4,
          ),
        );
    }
  return m;
}

/** Casts rays at the given meshes and a ground plane. Returns how hidden a point is, 0 to 1. */
function occluder(meshes: Mesh[]) {
  const occ = emptyMesh();
  for (const g of meshes) append(occ, { ...emptyMesh(), pos: g.pos, nor: g.nor, idx: g.idx });
  const gp = occ.pos.length / 3;
  for (const [x, z] of [
    [-40, -40],
    [40, -40],
    [40, 40],
    [-40, 40],
  ])
    occ.pos.push(x, 0, z);
  occ.idx.push(gp, gp + 2, gp + 1, gp, gp + 3, gp + 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(occ.pos), 3));
  geo.setIndex(occ.idx);
  const bvh = new MeshBVH(geo);
  const ray = new THREE.Ray(),
    N = 20,
    dirs: V3[] = Array.from({ length: N }, (_, i) => {
      const y = Math.sqrt(1 - (i + 0.5) / N),
        a = i * 2.39996,
        r = Math.sqrt(1 - y * y);
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    });
  return (p: V3, n: V3, far2: number) => {
    const u = norm(cross(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], n)),
      v = cross(n, u);
    let s = 0;
    ray.origin.set(p[0] + n[0] * 0.02, p[1] + n[1] * 0.02, p[2] + n[2] * 0.02);
    for (const d of dirs) {
      ray.direction.set(
        u[0] * d[0] + n[0] * d[1] + v[0] * d[2],
        u[1] * d[0] + n[1] * d[1] + v[1] * d[2],
        u[2] * d[0] + n[2] * d[1] + v[2] * d[2],
      );
      const h2 = bvh.raycastFirst(ray, THREE.DoubleSide, 0, far2);
      if (h2) s += 1 - (h2.distance / far2) * 0.7;
    }
    return s / N;
  };
}
function shade(meshes: Mesh[], occlusion: ReturnType<typeof occluder>) {
  for (const g of meshes)
    for (let i = 0; i < g.pos.length / 3; i++) {
      const o = occlusion(
          [g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]],
          [g.nor[i * 3], g.nor[i * 3 + 1], g.nor[i * 3 + 2]],
          2.2,
        ),
        k = 1 - 0.72 * Math.min(1, o * 1.15);
      g.col[i * 4] *= mix(k, 1, 0.1);
      g.col[i * 4 + 1] *= k;
      g.col[i * 4 + 2] *= mix(k, 0.92, 0.04);
    }
}
/** Leaf clusters around a tree's canopy, as [x, y, z, yaw, scale, shade]. */
function leafClusters(canopy: Canopy[], X: Xf, seed: number, Q: () => number): number[] {
  const out: number[] = [];
  for (const c of canopy) {
    const n = Math.round(30 * c.r * c.r + 12);
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n,
        a = i * 2.39996,
        rad = Math.sqrt(1 - y * y),
        k = 0.62 + Q() * 0.42,
        d: V3 = [Math.cos(a) * rad, y, Math.sin(a) * rad],
        p = X(add(c.p, mul([d[0], d[1] * 0.72, d[2]], c.r * k)));
      const shd = mix(0.55, 1.12, smooth(-0.9, 0.9, d[1] * 0.7 + (k - 0.8))) * (0.9 + Q() * 0.2);
      out.push(
        ...p.map((v) => +v.toFixed(2)),
        +(Math.atan2(d[0], d[2]) + seed + Q()).toFixed(2),
        +(0.75 + Q() * 0.5).toFixed(2),
        +shd.toFixed(2),
      );
    }
  }
  return out;
}
/**
 * The half of the village behind the match cameras: a second house, shade trees, the fence and the festival gate.
 * It is its own model because a match never shows it; only the walk around the village does.
 */
async function front() {
  const near = emptyMesh(),
    leaves = emptyMesh(),
    lantern = emptyMesh(),
    Q = rng(404),
    HX = xf([9.7, 0, 10.6], -2.42),
    h = house();
  append(near, place(h.m, HX));
  for (const l of h.lantern)
    append(
      lantern,
      place(starLantern(0.3), (p) => HX(add(p, l))),
    );
  const post = (x: number, z: number, h2: number, r = 0.045) =>
    append(
      near,
      tube(
        [
          [x, 0, z],
          [x + rr(-0.03, 0.03), h2, z + rr(-0.03, 0.03)],
        ],
        r,
        r * 0.9,
        jit(bamboo),
        0.85,
        3,
        6,
      ),
    );
  const fence = (a: [number, number], b: [number, number]) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      n = Math.round(L / 0.95);
    for (let i = 0; i <= n; i++) post(mix(a[0], b[0], i / n), mix(a[1], b[1], i / n), 0.95 + R() * 0.1);
    for (const y of [0.42, 0.78])
      append(
        near,
        tube(
          [
            [a[0], y, a[1]],
            [(a[0] + b[0]) / 2, y + 0.03, (a[1] + b[1]) / 2],
            [b[0], y, b[1]],
          ],
          0.03,
          0.028,
          jit(bamboo),
          0.85,
          8,
          6,
        ),
      );
  };
  fence([-13.2, 14.6], [-1.75, 14.6]);
  fence([1.75, 14.6], [13.2, 14.6]);
  fence([-13.2, 1.9], [-13.2, 14.6]);
  fence([13.2, 3.1], [13.2, 14.6]);
  fence([-14.1, -10], [-14.1, -1]);
  fence([13.0, -10], [13.0, 0.3]);
  fence([-14.1, -10], [-7.5, -10]);
  fence([7.8, -10], [13.0, -10]);
  // the closed end of the lane, and the festival gate
  fence([-1.9, -10], [0.9, -10]);
  for (const s of [-1, 1]) {
    for (const d of [0, 0.34]) post(s * (1.75 + d), 14.6, 3.5 - d * 0.5, 0.075);
    for (const y of [0.7, 1.5, 2.3])
      append(near, beam([s * 1.72, y, 14.6], [s * 2.12, y + 0.1, 14.6], 0.05, 0.05, jit(bamboo), 0.85));
    append(
      near,
      tube(
        [
          [s * 2.25, 2.75, 14.6],
          [s * 1.2, 3.5, 14.6],
          [0, 3.85, 14.6],
        ],
        0.07,
        0.06,
        jit(bamboo),
        0.85,
        10,
        7,
      ),
    );
    append(
      lantern,
      place(starLantern(0.24), (p) => add(p, [s * 1.1, 2.95, 14.6])),
    );
  }
  append(near, beam([-1.95, 3.1, 14.6], [1.95, 3.1, 14.6], 0.1, 0.1, jit(bamboo), 0.85));
  append(
    lantern,
    place(starLantern(0.36), (p) => add(p, [0, 3.3, 14.62])),
  );
  for (const y of [0.35, 0.72, 1.05]) append(near, beam([-1.72, y, 14.55], [1.72, y, 14.55], 0.06, 0.06, jit(bamboo), 0.85));
  for (let x = -1.5; x <= 1.5; x += 0.5)
    append(near, beam([x, 0.12, 14.5], [x, 1.15, 14.5], 0.05, 0.04, jit(bamboo), 0.85, [0, 0, 1]));
  for (const [x, z, s, c] of [
    [5.2, 12.9, 0.9, '#9a5f38'],
    [5.9, 13.3, 0.7, '#84502f'],
    [-12.4, 4.6, 0.95, '#a66c42'],
    [-12.5, 5.5, 0.7, '#84502f'],
  ] as const)
    append(near, place(jar(s, hex(c)), xf([x, 0, z])));
  for (const [x, z, yaw] of [
    [-9.2, 12.6, 0.35],
    [-11.9, 9.2, 1.45],
    [4.0, 13.5, 0],
  ] as const) {
    const B = xf([x, 0, z], yaw);
    for (const dz of [-0.13, 0.02, 0.17])
      append(near, place(beam([-1.3, 0.44, dz], [1.3, 0.44, dz], 0.135, 0.05, jit(woodL, 0.14)), B));
    for (const lx of [-1.05, 1.05])
      append(near, place(beam([lx, 0, 0.02], [lx, 0.42, 0.02], 0.34, 0.08, woodD, 0.92, [1, 0, 0]), B));
  }
  const clusters: number[] = [];
  for (const t of [
    { at: [-10.8, 0, 11.6] as V3, s: 1.3, seed: 53 },
    { at: [-4.6, 0, 17.4] as V3, s: 1.15, seed: 61 },
    { at: [14.9, 0, 6.2] as V3, s: 1.2, seed: 71 },
    { at: [5.6, 0, 17.2] as V3, s: 1.05, seed: 83 },
  ]) {
    const g = mangoTree(t.seed, t.s),
      X = xf(t.at, t.seed);
    append(near, place(g.m, X));
    clusters.push(...leafClusters(g.canopy, X, t.seed, Q));
  }
  for (const [x, z, s, sd] of [
    [12.2, 5.2, 1.05, 21],
    [-12.3, 13.4, 1.15, 25],
    [3.2, 15.9, 1.0, 29],
    [-15.2, 5.8, 1.2, 33],
  ] as const)
    append(leaves, place(banana(sd, s), xf([x, 0, z], sd)));
  for (const [x, z, hh, sd] of [
    [-8.6, 21, 7.2, 12],
    [1.4, 25, 7.6, 14],
    [10.8, 20.5, 6.8, 16],
    [-19, 9, 7.1, 18],
    [20, 2, 7.4, 20],
    [-21, -5, 6.9, 22],
    [19, -9, 7.3, 24],
  ] as const)
    append(leaves, place(sugarPalm(hh, sd), xf([x, 0, z], sd)));
  const fl = [hex('#df6f93'), hex('#f0c33c'), hex('#f4f0e6')];
  for (const [x, z, r, f] of [
    [-2.6, 14.0, 0.5, 1],
    [2.6, 14.0, 0.5, 1],
    [-6.6, 14.1, 0.55, 2],
    [-3.9, 14.2, 0.38, 0],
    [-12.6, 7.3, 0.55, 1],
    [-12.7, 2.6, 0.6, 3],
    [12.5, 4.0, 0.5, 2],
    [12.6, 7.0, 0.45, 1],
    [6.9, 14.0, 0.5, 3],
    [-8.1, 14.1, 0.42, 1],
    [-13.5, -5.2, 0.6, 1],
    [12.4, -5.9, 0.5, 2],
  ] as const)
    append(leaves, place(bush(Q, r, f ? fl[f - 1] : null), xf([x, 0, z], x)));
  shade([near], occluder([near, leaves]));
  await writeGlb('public/models/village.glb', [
    { name: 'near', mesh: near, mat: { name: 'near' } },
    { name: 'leaves', mesh: leaves, mat: { name: 'leaves', doubleSided: true, rough: 0.7 } },
    { name: 'lantern', mesh: lantern, mat: { name: 'lantern', doubleSided: true } },
  ]);
  writeFileSync('public/models/village-foliage.json', JSON.stringify({ stride: 6, clusters }));
  console.log(
    `village: near ${Math.round(near.idx.length / 3)} leaves ${Math.round(leaves.idx.length / 3)} tris, ${clusters.length / 6} leaf clusters, ${(statSync('public/models/village.glb').size / 1024).toFixed(0)} KB`,
  );
}

async function main() {
  await MeshoptSimplifier.ready;
  mkdirSync('public/models', { recursive: true });
  const t0 = Date.now();
  const near = emptyMesh(),
    cloth = emptyMesh(),
    leaves = emptyMesh(),
    lantern = emptyMesh(),
    far = emptyMesh();
  const HX = xf([-9.3, 0, -6.9], 0.42),
    h = house();
  append(near, place(h.m, HX));
  for (const l of h.lantern)
    append(
      lantern,
      place(starLantern(0.3), (p) => HX(add(p, l))),
    );
  const SX = xf([8.7, 0, -4.4], -0.72),
    st = stall();
  append(near, place(st.m, SX));
  append(cloth, place(st.cloth, SX));
  append(
    lantern,
    place(starLantern(0.2), (p) => SX(add(p, [1.1, 1.72, 1.0]))),
  );
  append(
    lantern,
    place(starLantern(0.2), (p) => SX(add(p, [-1.1, 1.72, 1.0]))),
  );
  for (const [x, z, s, c] of [
    [-8.9, -2.25, 1.0, '#9a5f38'],
    [-8.1, -2.75, 0.72, '#84502f'],
    [-9.75, -2.7, 0.82, '#a66c42'],
  ] as const)
    append(near, place(jar(s, hex(c)), xf([x, 0, z])));
  for (const p of [
    [7.25, 0.12, -2.72],
    [7.5, 0.12, -2.9],
    [7.02, 0.12, -2.98],
    [7.28, 0.33, -2.85],
    [7.72, 0.12, -2.66],
  ] as V3[])
    append(near, coconut(p));
  append(near, basket([8.35, 0, -2.35], 0.27, 0.26));
  for (const p of [
    [8.25, 0.27, -2.3],
    [8.47, 0.28, -2.42],
    [8.37, 0.43, -2.34],
  ] as V3[])
    append(near, coconut(p, 0.9));
  append(near, place(bicycle(), xf([5.6, 0, -5.9], 0.25)));
  for (const [x, z, yaw] of [
    [2.9, -7.7, 0.05],
    [-4.2, -8.2, 0.1],
  ] as const) {
    const B = xf([x, 0, z], yaw);
    for (const dz of [-0.13, 0.02, 0.17])
      append(near, place(beam([-1.3, 0.44, dz], [1.3, 0.44, dz], 0.135, 0.05, jit(woodL, 0.14)), B));
    for (const lx of [-1.05, 1.05])
      append(near, place(beam([lx, 0, 0.02], [lx, 0.42, 0.02], 0.34, 0.08, woodD, 0.92, [1, 0, 0]), B));
  }
  // bamboo fence along the field edge, open at the lane
  for (const [x0, x1] of [
    [-7.5, -1.9],
    [0.9, 7.8],
  ]) {
    const n = Math.round((x1 - x0) / 0.95);
    for (let i = 0; i <= n; i++) {
      const x = mix(x0, x1, i / n);
      append(
        near,
        tube(
          [
            [x, 0, -10],
            [x + rr(-0.03, 0.03), 0.95 + R() * 0.1, -10 + rr(-0.03, 0.03)],
          ],
          0.045,
          0.04,
          jit(bamboo),
          0.85,
          3,
          6,
        ),
      );
    }
    for (const y of [0.42, 0.78])
      append(
        near,
        tube(
          [
            [x0 - 0.1, y, -9.97],
            [mix(x0, x1, 0.5), y + 0.03, -9.95],
            [x1 + 0.1, y, -9.97],
          ],
          0.03,
          0.028,
          jit(bamboo),
          0.85,
          8,
          6,
        ),
      );
  }
  // New Year offering table beside the steps: cloth, fruit, candles, incense, flowers
  {
    const T = xf([-5.15, 0, -5.2], 0.42);
    append(near, place(beam([-0.5, 0.74, 0], [0.5, 0.74, 0], 0.62, 0.05, woodL), T));
    for (const x of [-0.42, 0.42])
      for (const z of [-0.24, 0.24]) append(near, place(beam([x, 0, z], [x, 0.72, z], 0.06, 0.06, woodD, 0.9, [0, 0, 1]), T));
    append(near, place(beam([-0.52, 0.775, 0], [0.52, 0.775, 0], 0.66, 0.012, hex('#e9c75a'), 0.95), T));
    append(near, place(beam([-0.52, 0.66, 0.33], [0.52, 0.66, 0.33], 0.012, 0.23, hex('#e9c75a'), 0.95), T));
    const tray = (x: number) =>
      append(
        near,
        place(
          lathe(
            [
              [0.001, 0],
              [0.07, 0],
              [0.04, 0.05],
              [0.13, 0.08],
              [0.145, 0.1],
              [0.001, 0.09],
            ],
            hex('#c9a04a'),
            0.35,
            14,
          ),
          (p) => T(add(p, [x, 0.78, 0])),
        ),
      );
    tray(-0.26);
    tray(0.28);
    for (let i = 0; i < 6; i++)
      append(
        near,
        place(
          ball(
            [(i % 3) * 0.075 - 0.335, 0.925 + (i > 2 ? 0.07 : 0), (i % 2) * 0.08 - 0.04],
            [0.045, 0.043, 0.045],
            jit(hex(i % 2 ? '#e08a2c' : '#c8453a')),
            0.5,
            6,
          ),
          T,
        ),
      );
    for (let i = 0; i < 6; i++)
      append(
        near,
        place(
          tube(
            [
              [0.24, 0.885, -0.03 + i * 0.014],
              [0.3, 0.93, -0.04 + i * 0.016],
              [0.37, 1.0, -0.05 + i * 0.02],
            ],
            0.018,
            0.012,
            jit(hex('#dcb83c')),
            0.6,
            5,
            6,
          ),
          T,
        ),
      );
    for (let i = 0; i < 5; i++)
      append(
        near,
        place(
          tube(
            [
              [-0.06 + i * 0.03, 0.78, -0.16],
              [-0.06 + i * 0.033, 1.08, -0.17],
            ],
            0.003,
            0.002,
            hex('#a8392f'),
            0.9,
            1,
            4,
          ),
          T,
        ),
      );
    for (const x of [-0.12, 0.13]) {
      append(
        near,
        place(
          tube(
            [
              [x, 0.78, 0.14],
              [x, 0.9, 0.14],
            ],
            0.015,
            0.014,
            hex('#f2e6c8'),
            0.5,
            1,
            7,
          ),
          T,
        ),
      );
      append(lantern, place(ball([x, 0.93, 0.14], [0.009, 0.022, 0.009], hex('#ffcf6a'), 0.5, 5), T));
    }
  }
  const trees = [
    { at: [5.9, 0, -8.4] as V3, s: 1.18, seed: 5 },
    { at: [10.9, 0, -7.6] as V3, s: 1.3, seed: 11 },
    { at: [-4.6, 0, -11.6] as V3, s: 1.05, seed: 23 },
    { at: [12.6, 0, 1.5] as V3, s: 1.15, seed: 31 },
    { at: [-13.4, 0, 0.5] as V3, s: 1.2, seed: 41 },
  ];
  const clusters: number[] = [];
  const Q = rng(99);
  for (const t of trees) {
    const g = mangoTree(t.seed, t.s),
      X = xf(t.at, t.seed);
    append(near, place(g.m, X));
    clusters.push(...leafClusters(g.canopy, X, t.seed, Q));
  }
  for (const [x, z, s, sd] of [
    [-7.0, -1.3 - 8.1, 0, 0],
    [-11.3, -3.1, 1.15, 3],
    [-10.9, -1.9, 0.9, 7],
    [9.9, -1.7, 1.0, 9],
    [11.4, -3.9, 1.2, 14],
    [-6.35, -9.0, 1.0, 17],
  ] as const)
    if (s) append(leaves, place(banana(sd, s), xf([x, 0, z], sd)));
  for (const [x, z, hh, sd] of [
    [-2.9, -12.5, 7.4, 2],
    [-0.7, -19, 6.6, 4],
    [1.5, -27, 7.2, 6],
    [-9.5, -21, 7.5, 8],
    [9.5, -24, 7, 10],
  ] as const)
    append(leaves, place(sugarPalm(hh, sd), xf([x, 0, z], sd)));
  const fl = hex('#df6f93');
  for (const [x, z, r, f] of [
    [-7.2, -4.1, 0.45, 1],
    [-6.4, -9.7, 0.55, 0],
    [10.3, -5.6, 0.6, 1],
    [6.9, -7.2, 0.5, 0],
    [-11.9, -2.3, 0.6, 1],
    [3.9, -9.5, 0.45, 1],
    [-2.5, -9.5, 0.4, 0],
    [8.1, -9.4, 0.6, 1],
    [12, -0.6, 0.6, 1],
  ] as const)
    append(leaves, place(bush(Q, r, f ? fl : null), xf([x, 0, z], x)));
  // far scenery: bunded rice fields, hedgerows and haystacks fading toward the horizon
  for (let i = 0; i < 34; i++) {
    const z = -34 - Q() * 26,
      x = mix(-52, 52, i / 33) + rr(-1.5, 1.5),
      s = 1.5 + Q() * 2.2;
    const g = part(
      displace(ellipsoid([0, s * 0.8, 0], [s * 1.15, s, s]), (a, b, c) => noise3(a * 1.3, b * 1.3, c * 1.3) * 0.4 * s * 0.4),
      [-s * 1.6, 0, -s * 1.5],
      [s * 1.6, s * 2.3, s * 1.5],
      s * 0.15,
      (_p, n) => mul(mixRgb(hex('#5b8a4a'), hex('#9cb878'), 0.5 + 0.5 * n[1]), 0.95) as Rgb,
      0.95,
      150,
    );
    append(far, place(g, xf([x, 0, z], i)));
  }
  for (let i = 0; i < 9; i++) {
    const z = -13 - i * 2.6;
    append(far, beam([-60, 0.03, z], [60, 0.03, z], 0.3, 0.06, mul(hex('#a9ac52'), 0.9 + 0.1 * (i % 2)) as Rgb, 0.95));
  }

  // ---- occlusion bake: every near vertex looks at the near scene plus a proxy for the canopies
  const occlusion = occluder([near, cloth, leaves]);
  shade([near, cloth], occlusion);
  const S = 192,
    ext = 15,
    px = Buffer.alloc(S * S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const wx = ((x + 0.5) / S) * 2 * ext - ext,
        wz = ((y + 0.5) / S) * 2 * ext - ext;
      px[y * S + x] = Math.round(255 * (1 - 0.8 * Math.min(1, occlusion([wx, 0.01, wz], [0, 1, 0], 2.6) * 1.2)));
    }
  await sharp(px, { raw: { width: S, height: S, channels: 1 } })
    .blur(0.8)
    .webp({ quality: 86 })
    .toFile('public/models/ground-ao.webp');
  await writeGlb('public/models/courtyard.glb', [
    { name: 'near', mesh: near, mat: { name: 'near' } },
    { name: 'stallcloth', mesh: cloth, mat: { name: 'krama', png: await kramaPng('#c0392f', '#f4e6d4', '#8f2a25') } },
    { name: 'leaves', mesh: leaves, mat: { name: 'leaves', doubleSided: true, rough: 0.7 } },
    { name: 'lantern', mesh: lantern, mat: { name: 'lantern', doubleSided: true } },
    { name: 'far', mesh: far, mat: { name: 'far' } },
  ]);
  writeFileSync('public/models/foliage.json', JSON.stringify({ stride: 6, clusters }));
  console.log(
    `courtyard: near ${Math.round(near.idx.length / 3)} leaves ${Math.round(leaves.idx.length / 3)} far ${Math.round(far.idx.length / 3)} tris, ${clusters.length / 6} leaf clusters, ${(statSync('public/models/courtyard.glb').size / 1024).toFixed(0)} KB, ${((Date.now() - t0) / 1000).toFixed(1)}s`,
  );
  await front();
}
void main();
