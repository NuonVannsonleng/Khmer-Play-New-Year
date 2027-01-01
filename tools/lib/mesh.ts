import { MeshoptSimplifier } from 'meshoptimizer';
import { type Sdf, type V3, add, cross, dot, len, lerp3, mul, norm, sub } from './sdf';

export type Rgb = [number, number, number];
/** sRGB hex to linear RGB, which is what vertex colours and glTF factors store. */
export const hex = (h: string): Rgb => {
  const n = parseInt(h.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
};
export const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export interface Mesh {
  pos: number[];
  nor: number[];
  col: number[];
  uv: number[];
  idx: number[];
  joints: number[];
  weights: number[];
  morphs?: number[][];
}
export const emptyMesh = (): Mesh => ({ pos: [], nor: [], col: [], uv: [], idx: [], joints: [], weights: [] });
export function append(dst: Mesh, src: Mesh) {
  const base = dst.pos.length / 3;
  for (const k of ['pos', 'nor', 'col', 'uv', 'joints', 'weights'] as const) {
    const s = src[k],
      d = dst[k];
    for (let i = 0; i < s.length; i++) d.push(s[i]);
  }
  for (const i of src.idx) dst.idx.push(i + base);
  if (src.morphs) {
    dst.morphs ??= src.morphs.map(() => []);
    src.morphs.forEach((m, i) => {
      for (const v of m) dst.morphs![i].push(v);
    });
  }
  return dst;
}

const gradient = (f: Sdf, x: number, y: number, z: number, e: number): V3 =>
  norm([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]);

/** Surface nets with coarse block culling, then re-projection onto the true isosurface. */
export function polygonize(f: Sdf, min: V3, max: V3, h: number): { pos: number[]; nor: number[]; idx: number[] } {
  const n = [0, 1, 2].map((a) => Math.ceil((max[a] - min[a]) / h) + 1);
  const [nx, ny, nz] = n;
  const field = new Float32Array(nx * ny * nz).fill(1);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const B = 8,
    R = B * h * 0.5 * Math.sqrt(3) * 1.35 + h;
  const live: V3[] = [];
  for (let k = 0; k < nz; k += B)
    for (let j = 0; j < ny; j += B)
      for (let i = 0; i < nx; i += B) {
        const c = f(min[0] + (i + B / 2) * h, min[1] + (j + B / 2) * h, min[2] + (k + B / 2) * h);
        if (c > R) continue;
        const inside = c < -R;
        if (!inside) live.push([i, j, k]);
        for (let kk = k; kk < Math.min(k + B, nz); kk++)
          for (let jj = j; jj < Math.min(j + B, ny); jj++)
            for (let ii = i; ii < Math.min(i + B, nx); ii++)
              field[at(ii, jj, kk)] = inside ? -1 : f(min[0] + ii * h, min[1] + jj * h, min[2] + kk * h);
      }
  const vid = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [],
    nor: number[] = [],
    idx: number[] = [];
  const cells: V3[] = [];
  for (const [bi, bj, bk] of live)
    for (let k = Math.max(bk - 1, 0); k < Math.min(bk + B, nz - 1); k++)
      for (let j = Math.max(bj - 1, 0); j < Math.min(bj + B, ny - 1); j++)
        for (let i = Math.max(bi - 1, 0); i < Math.min(bi + B, nx - 1); i++) {
          if (vid[at(i, j, k)] !== -1) continue;
          let mask = 0;
          const g: number[] = [];
          for (let c = 0; c < 8; c++) {
            const v = field[at(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))];
            g.push(v);
            if (v < 0) mask |= 1 << c;
          }
          if (mask === 0 || mask === 255) continue;
          let sx = 0,
            sy = 0,
            sz = 0,
            cnt = 0;
          for (let a = 0; a < 8; a++)
            for (let ax = 0; ax < 3; ax++) {
              const b = a | (1 << ax);
              if (b === a) continue;
              if (g[a] < 0 === g[b] < 0) continue;
              const t = g[a] / (g[a] - g[b]);
              sx += (a & 1) + (ax === 0 ? t : 0);
              sy += ((a >> 1) & 1) + (ax === 1 ? t : 0);
              sz += ((a >> 2) & 1) + (ax === 2 ? t : 0);
              cnt++;
            }
          let p: V3 = [min[0] + (i + sx / cnt) * h, min[1] + (j + sy / cnt) * h, min[2] + (k + sz / cnt) * h];
          const e = h * 0.35;
          for (let it = 0; it < 3; it++) {
            const d = f(...p);
            const gr = gradient(f, p[0], p[1], p[2], e);
            const s = Math.max(-h * 0.6, Math.min(h * 0.6, d));
            p = [p[0] - gr[0] * s, p[1] - gr[1] * s, p[2] - gr[2] * s];
          }
          const gr = gradient(f, p[0], p[1], p[2], h * 0.5);
          vid[at(i, j, k)] = pos.length / 3;
          cells.push([i, j, k]);
          pos.push(...p);
          nor.push(...gr);
        }
  for (const [i, j, k] of cells) {
    const s0 = field[at(i, j, k)] < 0;
    const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (flip) idx.push(a, c, b, a, d, c);
      else idx.push(a, b, c, a, c, d);
    };
    if (j > 0 && k > 0 && s0 !== field[at(i + 1, j, k)] < 0)
      quad(vid[at(i, j - 1, k - 1)], vid[at(i, j, k - 1)], vid[at(i, j, k)], vid[at(i, j - 1, k)], !s0);
    if (i > 0 && k > 0 && s0 !== field[at(i, j + 1, k)] < 0)
      quad(vid[at(i - 1, j, k - 1)], vid[at(i - 1, j, k)], vid[at(i, j, k)], vid[at(i, j, k - 1)], !s0);
    if (i > 0 && j > 0 && s0 !== field[at(i, j, k + 1)] < 0)
      quad(vid[at(i - 1, j - 1, k)], vid[at(i, j - 1, k)], vid[at(i, j, k)], vid[at(i - 1, j, k)], !s0);
  }
  return { pos, nor, idx };
}

export function compact(m: Mesh): Mesh {
  const map = new Map<number, number>();
  const o = emptyMesh();
  const has = (k: 'uv' | 'col' | 'joints' | 'weights') => m[k].length > 0;
  if (m.morphs) o.morphs = m.morphs.map(() => []);
  for (const i of m.idx) {
    let n = map.get(i);
    if (n === undefined) {
      n = map.size;
      map.set(i, n);
      for (let c = 0; c < 3; c++) {
        o.pos.push(m.pos[i * 3 + c]);
        o.nor.push(m.nor[i * 3 + c]);
      }
      if (has('uv')) o.uv.push(m.uv[i * 2], m.uv[i * 2 + 1]);
      for (let c = 0; c < 4; c++) {
        if (has('col')) o.col.push(m.col[i * 4 + c]);
        if (has('joints')) {
          o.joints.push(m.joints[i * 4 + c]);
          o.weights.push(m.weights[i * 4 + c]);
        }
      }
      m.morphs?.forEach((mm, t) => {
        for (let c = 0; c < 3; c++) o.morphs![t].push(mm[i * 3 + c]);
      });
    }
    o.idx.push(n);
  }
  return o;
}
/** Simplify to about targetTris while respecting curvature. */
export function simplify(m: Mesh, targetTris: number, err = 0.02): Mesh {
  if (m.idx.length / 3 <= targetTris) return m;
  const attrs = new Float32Array(m.nor);
  const [out] = MeshoptSimplifier.simplifyWithAttributes(
    new Uint32Array(m.idx),
    new Float32Array(m.pos),
    3,
    attrs,
    3,
    [0.35, 0.35, 0.35],
    null,
    targetTris * 3,
    err,
    [],
  );
  return compact({ ...m, idx: Array.from(out) });
}

export type ColorFn = (p: V3, n: V3) => Rgb;
/** Sculpt a part: SDF to coloured mesh. Roughness rides in the vertex-colour alpha. */
export function part(f: Sdf, min: V3, max: V3, h: number, color: Rgb | ColorFn, rough: number, tris: number): Mesh {
  const g = polygonize(f, min, max, h);
  let m: Mesh = { ...emptyMesh(), pos: g.pos, nor: g.nor, idx: g.idx };
  m = simplify(m, tris);
  const nV = m.pos.length / 3;
  for (let i = 0; i < nV; i++) {
    const p: V3 = [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]],
      n: V3 = [m.nor[i * 3], m.nor[i * 3 + 1], m.nor[i * 3 + 2]];
    const c = typeof color === 'function' ? color(p, n) : color;
    m.col.push(c[0], c[1], c[2], rough);
    m.uv.push(0, 0);
  }
  return m;
}

// ---- sweeps ------------------------------------------------------------------
export function spline(pts: V3[], n: number): V3[] {
  const out: V3[] = [];
  const N = pts.length - 1;
  for (let s = 0; s <= n; s++) {
    const u = (s / n) * N,
      i = Math.min(Math.floor(u), N - 1),
      t = u - i;
    const p1 = pts[i],
      p2 = pts[i + 1],
      p0 = i > 0 ? pts[i - 1] : sub(mul(p1, 2), p2),
      p3 = i < N - 1 ? pts[i + 2] : sub(mul(p2, 2), p1);
    const q = (a: number) =>
      0.5 *
      (2 * p1[a] +
        (p2[a] - p0[a]) * t +
        (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t +
        (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t * t * t);
    out.push([q(0), q(1), q(2)]);
  }
  return out;
}
export interface SweepOpts {
  width: (t: number) => number;
  thick: (t: number) => number;
  seg?: number;
  sides?: number;
  up?: V3 | ((t: number, p: V3) => V3);
  ridges?: number;
  ridgeDepth?: number;
  color: Rgb | ((t: number, a: number) => Rgb);
  rough: number;
  cap?: boolean;
  twist?: number;
  uvScale?: [number, number];
}
/** Sweep a (ridged) elliptical section along a path. width lies across `up`, thick along it. */
export function sweep(path: V3[], o: SweepOpts): Mesh {
  const seg = o.seg ?? 12,
    sides = o.sides ?? 8,
    m = emptyMesh();
  const pts = spline(path, seg);
  for (let s = 0; s <= seg; s++) {
    const t = s / seg,
      p = pts[s];
    const T = norm(sub(pts[Math.min(s + 1, seg)], pts[Math.max(s - 1, 0)]));
    const upv = typeof o.up === 'function' ? o.up(t, p) : (o.up ?? [0, 1, 0]);
    let N = norm(sub(upv as V3, mul(T, dot(upv as V3, T))));
    if (len(N) < 0.5) N = [1, 0, 0];
    let B = cross(T, N);
    if (o.twist) {
      const a = o.twist * t,
        c = Math.cos(a),
        s2 = Math.sin(a);
      const N2 = add(mul(N, c), mul(B, s2));
      B = add(mul(B, c), mul(N, -s2));
      N = N2;
    }
    const w = o.width(t),
      th = o.thick(t);
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2,
        r = 1 + (o.ridges ? Math.cos(a * o.ridges) * (o.ridgeDepth ?? 0.12) : 0);
      const ca = Math.cos(a),
        sa = Math.sin(a);
      m.pos.push(...add(p, add(mul(B, ca * w * r), mul(N, sa * th * r))));
      m.nor.push(...norm(add(mul(B, ca / Math.max(w, 1e-4)), mul(N, sa / Math.max(th, 1e-4)))));
      const c = typeof o.color === 'function' ? o.color(t, a) : o.color;
      m.col.push(...c, o.rough);
      m.uv.push((k / sides) * (o.uvScale?.[0] ?? 1), t * (o.uvScale?.[1] ?? 1));
    }
  }
  const row = sides + 1;
  for (let s = 0; s < seg; s++)
    for (let k = 0; k < sides; k++) {
      const a = s * row + k,
        b = a + 1,
        c = a + row,
        d = c + 1;
      m.idx.push(a, d, b, a, c, d);
    }
  for (const end of o.cap === false ? [] : [0, seg]) {
    const c0 = m.pos.length / 3,
      p = pts[end],
      T = norm(sub(pts[end === 0 ? 0 : seg], pts[end === 0 ? 1 : seg - 1]));
    m.pos.push(...p);
    m.nor.push(...T);
    const c = typeof o.color === 'function' ? o.color(end / seg, 0) : o.color;
    m.col.push(...c, o.rough);
    m.uv.push(0.5, end / seg);
    for (let k = 0; k < sides; k++) {
      const a = end * row + k;
      if (end === 0) m.idx.push(c0, a, a + 1);
      else m.idx.push(c0, a + 1, a);
    }
  }
  recomputeNormals(m);
  return m;
}
/** Area-weighted normals, welding coincident positions so seams stay smooth. */
export function recomputeNormals(m: Mesh, weld = true, creaseCos = -1) {
  const n = m.pos.length / 3,
    key = (i: number) =>
      `${Math.round(m.pos[i * 3] * 1e5)},${Math.round(m.pos[i * 3 + 1] * 1e5)},${Math.round(m.pos[i * 3 + 2] * 1e5)}`;
  const face: V3[] = [];
  const acc = new Map<string | number, V3[]>();
  for (let f = 0; f < m.idx.length; f += 3) {
    const [a, b, c] = [m.idx[f], m.idx[f + 1], m.idx[f + 2]];
    const P = (i: number): V3 => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]];
    const fn = cross(sub(P(b), P(a)), sub(P(c), P(a)));
    face.push(fn);
    for (const i of [a, b, c]) {
      const k = weld ? key(i) : i;
      let l = acc.get(k);
      if (!l) acc.set(k, (l = []));
      l.push(fn);
    }
  }
  const own: V3[] = Array.from({ length: n }, () => [0, 0, 0]);
  for (let f = 0; f < m.idx.length; f += 3)
    for (let c = 0; c < 3; c++) {
      const i = m.idx[f + c];
      own[i] = add(own[i], face[f / 3]);
    }
  for (let i = 0; i < n; i++) {
    const o = norm(own[i]);
    let s: V3 = [0, 0, 0];
    for (const fn of acc.get(weld ? key(i) : i) ?? []) if (dot(norm(fn), o) > creaseCos) s = add(s, fn);
    const r = norm(s);
    if (len(s) > 1e-14) {
      m.nor[i * 3] = r[0];
      m.nor[i * 3 + 1] = r[1];
      m.nor[i * 3 + 2] = r[2];
    }
  }
}

// ---- skinning ------------------------------------------------------------------
export interface BoneSeg {
  index: number;
  a: V3;
  b: V3;
  r: number;
}
const segDist = (p: V3, s: BoneSeg) => {
  const ab = sub(s.b, s.a),
    t = Math.max(0, Math.min(1, dot(sub(p, s.a), ab) / (dot(ab, ab) || 1e-9)));
  return len(sub(p, lerp3(s.a, s.b, t)));
};
/** Inverse-distance capsule weights followed by mesh Laplacian smoothing. */
export function skin(m: Mesh, bones: BoneSeg[], power = 4, smoothIters = 6, falloff = 0.012) {
  const n = m.pos.length / 3,
    B = bones.length;
  let w = new Float32Array(n * B);
  for (let i = 0; i < n; i++) {
    const p: V3 = [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]];
    let s = 0;
    for (let b = 0; b < B; b++) {
      const d = Math.max(0, segDist(p, bones[b]) - bones[b].r) + falloff;
      const v = 1 / d ** power;
      w[i * B + b] = v;
      s += v;
    }
    for (let b = 0; b < B; b++) w[i * B + b] /= s;
  }
  if (smoothIters > 0 && B > 1) {
    const nb: Set<number>[] = Array.from({ length: n }, () => new Set());
    for (let f = 0; f < m.idx.length; f += 3) {
      const [a, b, c] = [m.idx[f], m.idx[f + 1], m.idx[f + 2]];
      nb[a].add(b).add(c);
      nb[b].add(a).add(c);
      nb[c].add(a).add(b);
    }
    for (let it = 0; it < smoothIters; it++) {
      const o = new Float32Array(w.length);
      for (let i = 0; i < n; i++) {
        const k = nb[i].size || 1;
        for (let b = 0; b < B; b++) {
          let s = 0;
          for (const j of nb[i]) s += w[j * B + b];
          o[i * B + b] = nb[i].size ? w[i * B + b] * 0.5 + (s / k) * 0.5 : w[i * B + b];
        }
      }
      w = o;
    }
  }
  m.joints = [];
  m.weights = [];
  for (let i = 0; i < n; i++) {
    const order = Array.from({ length: B }, (_, b) => b)
      .sort((a, b) => w[i * B + b] - w[i * B + a])
      .slice(0, 4);
    let s = 0;
    for (const b of order) s += w[i * B + b];
    for (let c = 0; c < 4; c++) {
      const b = order[c];
      const v = b === undefined ? 0 : w[i * B + b] / s;
      m.joints.push(v > 0.004 ? bones[b].index : 0);
      m.weights.push(v > 0.004 ? v : 0);
    }
    const q = m.weights.length - 4,
      t = m.weights[q] + m.weights[q + 1] + m.weights[q + 2] + m.weights[q + 3];
    for (let c = 0; c < 4; c++) m.weights[q + c] /= t;
  }
  return m;
}
export const rigid = (m: Mesh, joint: number) => {
  const n = m.pos.length / 3;
  m.joints = [];
  m.weights = [];
  for (let i = 0; i < n; i++) {
    m.joints.push(joint, 0, 0, 0);
    m.weights.push(1, 0, 0, 0);
  }
  return m;
};
export const transform = (m: Mesh, f: (p: V3) => V3) => {
  for (let i = 0; i < m.pos.length; i += 3) {
    const p = f([m.pos[i], m.pos[i + 1], m.pos[i + 2]]);
    m.pos[i] = p[0];
    m.pos[i + 1] = p[1];
    m.pos[i + 2] = p[2];
  }
  recomputeNormals(m);
  return m;
};
