/** Small signed-distance sculpting kit. Distances in metres, Y up, characters face +Z (their left is +X). */
export type V3 = [number, number, number];
export type Sdf = (x: number, y: number, z: number) => number;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const mirror = (p: V3): V3 => [-p[0], p[1], p[2]];

export const sphere =
  (c: V3, r: number): Sdf =>
  (x, y, z) =>
    Math.hypot(x - c[0], y - c[1], z - c[2]) - r;
export const ellipsoid = (c: V3, r: V3, rotZ = 0, rotX = 0, rotY = 0): Sdf => {
  const cz = Math.cos(rotZ),
    sz = Math.sin(rotZ),
    cx = Math.cos(rotX),
    sx = Math.sin(rotX),
    cy = Math.cos(rotY),
    sy = Math.sin(rotY);
  return (x, y, z) => {
    let px = x - c[0],
      py = y - c[1],
      pz = z - c[2],
      t;
    if (rotY) {
      t = px * cy - pz * sy;
      pz = px * sy + pz * cy;
      px = t;
    }
    if (rotZ) {
      t = px * cz + py * sz;
      py = -px * sz + py * cz;
      px = t;
    }
    if (rotX) {
      t = py * cx + pz * sx;
      pz = -py * sx + pz * cx;
      py = t;
    }
    const k0 = Math.hypot(px / r[0], py / r[1], pz / r[2]);
    const k1 = Math.hypot(px / (r[0] * r[0]), py / (r[1] * r[1]), pz / (r[2] * r[2]));
    return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
  };
};
/** Tapered capsule. */
export const cone = (a: V3, b: V3, ra: number, rb: number): Sdf => {
  const ba = sub(b, a),
    bb = dot(ba, ba) || 1e-9;
  return (x, y, z) => {
    const px = x - a[0],
      py = y - a[1],
      pz = z - a[2];
    const h = clamp((px * ba[0] + py * ba[1] + pz * ba[2]) / bb, 0, 1);
    return Math.hypot(px - ba[0] * h, py - ba[1] * h, pz - ba[2] * h) - (ra + (rb - ra) * h);
  };
};
export const box =
  (c: V3, h: V3, r = 0): Sdf =>
  (x, y, z) => {
    const qx = Math.abs(x - c[0]) - h[0] + r,
      qy = Math.abs(y - c[1]) - h[1] + r,
      qz = Math.abs(z - c[2]) - h[2] + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
  };
export const torus = (c: V3, axis: V3, R: number, r: number): Sdf => {
  const n = norm(axis);
  return (x, y, z) => {
    const p: V3 = [x - c[0], y - c[1], z - c[2]];
    const h = dot(p, n);
    return Math.hypot(Math.sqrt(Math.max(0, dot(p, p) - h * h)) - R, h) - r;
  };
};
export const smin = (a: number, b: number, k: number) => {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const union =
  (k: number, ...f: Sdf[]): Sdf =>
  (x, y, z) => {
    let d = f[0](x, y, z);
    for (let i = 1; i < f.length; i++) d = smin(d, f[i](x, y, z), k);
    return d;
  };
export const subtract =
  (k: number, a: Sdf, ...bs: Sdf[]): Sdf =>
  (x, y, z) => {
    let d = a(x, y, z);
    for (const b of bs) d = -smin(-d, b(x, y, z), k);
    return d;
  };
export const intersect =
  (k: number, ...f: Sdf[]): Sdf =>
  (x, y, z) => {
    let d = -f[0](x, y, z);
    for (let i = 1; i < f.length; i++) d = smin(d, -f[i](x, y, z), k);
    return -d;
  };
export const offset =
  (f: Sdf, o: number): Sdf =>
  (x, y, z) =>
    f(x, y, z) - o;
export const displace =
  (f: Sdf, g: Sdf): Sdf =>
  (x, y, z) => {
    const d = f(x, y, z);
    return d > 0.06 || d < -0.06 ? d : d + g(x, y, z);
  };
export const halfSpace = (n: V3, d: number): Sdf => {
  const m = norm(n);
  return (x, y, z) => x * m[0] + y * m[1] + z * m[2] - d;
};
export const symX =
  (f: Sdf): Sdf =>
  (x, y, z) =>
    f(Math.abs(x), y, z);

/** Key = [y, centreX, centreZ, halfWidth, halfDepth, squareness?]. Loft along Y with smooth interpolation. */
export type LoftKey = [number, number, number, number, number, number?];
export function loftAt(keys: LoftKey[], y: number): [number, number, number, number, number] {
  const n = keys.length;
  let i = 0;
  while (i < n - 2 && y > keys[i + 1][0]) i++;
  const k1 = keys[i],
    k2 = keys[i + 1],
    k0 = keys[Math.max(0, i - 1)],
    k3 = keys[Math.min(n - 1, i + 2)];
  const h = k2[0] - k1[0];
  const t = clamp((y - k1[0]) / h, 0, 1),
    t2 = t * t,
    t3 = t2 * t;
  const out: number[] = [];
  for (let c = 1; c <= 5; c++) {
    const a = k1[c] ?? 2,
      b = k2[c] ?? 2;
    const s1 = i === 0 ? (b - a) / h : (b - (k0[c] ?? 2)) / (k2[0] - k0[0]);
    const s2 = i === n - 2 ? (b - a) / h : ((k3[c] ?? 2) - a) / (k3[0] - k1[0]);
    let m1 = s1 * h,
      m2 = s2 * h;
    const d = b - a; // monotone clamp keeps silhouettes free of overshoot
    if (Math.abs(d) < 1e-9) {
      m1 = m2 = 0;
    } else {
      if (m1 / d < 0) m1 = 0;
      if (m2 / d < 0) m2 = 0;
      if (m1 / d > 3) m1 = 3 * d;
      if (m2 / d > 3) m2 = 3 * d;
    }
    out.push((2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * b + (t3 - t2) * m2);
  }
  return out as [number, number, number, number, number];
}
/** Loft solid along Y. Pass rounding to soften the end caps. */
export const loft = (keysIn: LoftKey[], round = 0.01): Sdf => {
  const keys = [...keysIn].sort((a, b) => a[0] - b[0]);
  const y0 = keys[0][0],
    y1 = keys[keys.length - 1][0];
  return (x, y, z) => {
    const [cx, cz, a, b, e] = loftAt(keys, clamp(y, y0, y1));
    const nx = Math.abs(x - cx) / a,
      nz = Math.abs(z - cz) / b;
    const k = e === 2 ? Math.hypot(nx, nz) : Math.pow(Math.pow(nx, e) + Math.pow(nz, e), 1 / e);
    const side = (k - 1) * Math.min(a, b);
    const cap = Math.max(y - y1, y0 - y);
    const ax = side + round,
      bx = cap + round;
    return Math.min(Math.max(ax, bx), 0) + Math.hypot(Math.max(ax, 0), Math.max(bx, 0)) - round;
  };
};
export const shell =
  (outer: Sdf, t: number): Sdf =>
  (x, y, z) => {
    const d = outer(x, y, z);
    return Math.max(d, -d - t);
  };

// ---- noise -----------------------------------------------------------------
const hash = (x: number, y: number, z: number) => {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
export const noise3 = (x: number, y: number, z: number) => {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    zi = Math.floor(z);
  const s = (t: number) => t * t * (3 - 2 * t);
  const u = s(x - xi),
    v = s(y - yi),
    w = s(z - zi);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return (
    l(
      l(l(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), l(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v),
      l(l(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), l(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v),
      w,
    ) *
      2 -
    1
  );
};
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
