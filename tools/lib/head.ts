import {
  type Sdf,
  type V3,
  add,
  box,
  clamp,
  cone,
  cross,
  displace,
  dot,
  ellipsoid,
  intersect,
  mix,
  mul,
  noise3,
  norm,
  offset,
  rng,
  smin,
  smooth,
  sphere,
  sub,
  subtract,
  symX,
  torus,
  union,
} from './sdf';
import { type Mesh, type Rgb, append, emptyMesh, hex, mixRgb, part, recomputeNormals, rigid, skin, sweep } from './mesh';
import { BI, type Rig, segs } from './skeleton';
import type { Spec } from './specs';

/** Everything here is in head space: origin between the ears, +Z out of the face. */
export function headSdf(s: Spec, r: Rig) {
  const f = s.face,
    E = r.eye;
  const cranium = ellipsoid([0, 0.034, -0.016], [0.096 * f.w, 0.112, 0.114]);
  const face = ellipsoid([0, -0.042, 0.022], [0.0755 * f.w * mix(1, f.jaw, 0.6), 0.078, 0.073]);
  const jaw = symX(ellipsoid([0.0265 * f.jaw, -0.079, 0.018], [0.0315 * f.jaw, 0.032, 0.046]));
  const chin = ellipsoid([0, -0.112, 0.056], [0.0205 * f.chin * (s.fem ? 1 : 1.2), 0.0175, 0.02]);
  const cheek = symX(ellipsoid([0.045 * f.w, -0.046, 0.056], [0.029, 0.024 * f.cheek, 0.027]));
  let d: Sdf = union(0.045, cranium, face, jaw);
  d = union(0.032, d, chin, cheek);
  d = subtract(0.03, d, symX(ellipsoid([E[0], E[1] + 0.002, 0.118], [0.032, 0.021, 0.026]))); // sockets
  d = union(0.022, d, symX(ellipsoid([E[0] - 0.002, E[1] + 0.03, 0.073], [0.03, 0.008, 0.014], 0.06))); // brow ridge
  d = union(0.024, d, ellipsoid([0, -0.088, 0.07], [0.034, 0.02, 0.0235])); // muzzle
  const n = f.nose;
  const nose = union(
    0.012,
    cone([0, 0.006, 0.084], [0, -0.042, 0.102], 0.0088, 0.012 * mix(1, n, 0.5)),
    sphere([0, -0.0475, 0.106], 0.0158 * mix(1, n, 0.6)),
    symX(ellipsoid([0.0138 * n, -0.0535, 0.0945], [0.0105 * n, 0.0088, 0.0125])),
  );
  d = union(0.013, d, nose);
  d = subtract(0.005, d, symX(ellipsoid([0.0072 * n, -0.0665, 0.1], [0.0044, 0.0052, 0.0075])));
  // lids: a skin shell that hugs the eyeball, opened by an almond
  const lidShell = symX(sphere(E, r.eyeR + 0.0036));
  d = union(0.009, d, lidShell);
  const almond = eyeOpening(s);
  d = subtract(0.0012, d, (x, y, z) => {
    const ax = Math.abs(x) - E[0];
    return Math.max(almond(ax, y - E[1]), E[2] - z);
  });
  // ears
  const ear = symX(
    subtract(
      0.006,
      union(
        0.006,
        ellipsoid([0.098 * f.w, -0.012, -0.012], [0.0095, 0.031, 0.021], -0.16, 0, 0.35),
        sphere([0.094 * f.w, -0.038, -0.004], 0.0095),
      ),
      ellipsoid([0.108 * f.w, -0.008, -0.006], [0.0075, 0.019, 0.0115], -0.16, 0, 0.35),
    ),
  );
  d = union(0.006, d, ear);
  return d;
}
/** Signed 2D almond in eye space, outer corner slightly lifted. */
export function eyeShape(s: Spec) {
  const w = 0.0268 * s.face.eyeW,
    up = 0.0192 * s.face.eyeH,
    lo = 0.0138 * s.face.eyeH;
  return { w, up, lo, tilt: 0.1 };
}
function eyeOpening(s: Spec) {
  const { w, up, lo, tilt } = eyeShape(s),
    Ru = (w * w + up * up) / (2 * up),
    Rl = (w * w + lo * lo) / (2 * lo),
    c = Math.cos(tilt),
    sn = Math.sin(tilt);
  return (x: number, y: number) => {
    const px = x * c + y * sn,
      py = -x * sn + y * c;
    return Math.max(Math.hypot(px, py - (up - Ru)) - Ru, Math.hypot(px, py + (lo - Rl)) - Rl);
  };
}
const surfaceZ = (d: Sdf, x: number, y: number, z0 = 0.16) => {
  let z = z0;
  for (let i = 0; i < 80; i++) {
    const v = d(x, y, z);
    if (v < 0.00005) break;
    z -= Math.max(v * 0.5, 0.00008);
    if (z < 0) break;
  }
  for (let i = 0; i < 14; i++) z -= clamp(d(x, y, z), -0.004, 0.004) * 0.9;
  return z;
};
const shift = (m: Mesh, o: V3) => {
  for (let i = 0; i < m.pos.length; i += 3) {
    m.pos[i] += o[0];
    m.pos[i + 1] += o[1];
    m.pos[i + 2] += o[2];
  }
  return m;
};

export function buildHead(s: Spec, r: Rig, q: number) {
  const d = headSdf(s, r),
    skinC = hex(s.skin),
    blush = hex(s.blush),
    lip = hex(s.lip);
  const color = (p: V3): Rgb => {
    const cheekD = Math.hypot(Math.abs(p[0]) - 0.052, (p[1] + 0.046) * 1.2, (p[2] - 0.075) * 0.7),
      noseD = Math.hypot(p[0], p[1] + 0.05, (p[2] - 0.11) * 0.8),
      earD = Math.max(0, Math.abs(p[0]) - 0.094);
    let t = 0.34 * smooth(0.042, 0.006, cheekD) + 0.3 * smooth(0.03, 0.006, noseD) + smooth(0, 0.02, earD) * 0.3;
    t = clamp(t, 0, 0.6);
    const c = mixRgb(skinC, blush, t);
    const eyeD = Math.hypot(Math.abs(p[0]) - r.eye[0], p[1] - r.eye[1]); // soft shade tucked around the eye
    return mixRgb(c, mul(skinC, 0.55) as Rgb, 0.45 * smooth(0.034, 0.024, eyeD) * smooth(0.05, 0.07, p[2]));
  };
  const head = part(d, [-0.13, -0.14, -0.15], [0.13, 0.165, 0.14], 0.0027, color, 0.56, Math.round(5200 * q));
  rigid(head, BI.head);
  shift(head, r.C);
  const face = buildFace(s, r, d, skinC, lip);
  return { head, face, eyes: buildEyes(s, r, skinC), d };
}

// ---- eyes & lids -------------------------------------------------------------
function buildEyes(s: Spec, r: Rig, skinC: Rgb): { eyes: Mesh; lids: Mesh } {
  const eyes = emptyMesh(),
    lids = emptyMesh(),
    R = r.eyeR,
    iris = hex(s.iris),
    lashC = hex('#140d0e');
  for (const m of [1, -1]) {
    const j = m === 1 ? BI.eyeL : BI.eyeR,
      c = add(r.C, [r.eye[0] * m, r.eye[1], r.eye[2]]),
      e = emptyMesh();
    const rings: [number, Rgb, number][] = [];
    const dk: Rgb = [0.006, 0.004, 0.004],
      limb = mul(iris, 0.35) as Rgb,
      white = hex('#f4efe8'),
      pink = hex('#dcb9a6');
    const d2r = Math.PI / 180;
    const ring = (a: number, col: Rgb, rr: number) => rings.push([a * d2r, col, rr]);
    ring(0, dk, 0.99);
    ring(14, dk, 0.99);
    ring(14.1, mul(iris, 0.9) as Rgb, 0.985);
    ring(21, mul(iris, 1.7) as Rgb, 0.985);
    ring(27, mul(iris, 1.0) as Rgb, 0.99);
    ring(28.2, limb, 0.995);
    ring(31, limb, 0.998);
    ring(31.6, white, 1);
    ring(44, white, 1);
    ring(56, mixRgb(white, pink, 0.5), 1);
    ring(74, pink, 1);
    ring(100, pink, 1);
    const N = 28;
    rings.forEach(([a, col, rr]) => {
      for (let k = 0; k <= N; k++) {
        const t = (k / N) * Math.PI * 2,
          n: V3 = [Math.sin(a) * Math.cos(t), Math.sin(a) * Math.sin(t), Math.cos(a)];
        e.pos.push(...add(c, mul(n, R * rr)));
        e.nor.push(...n);
        const lit = a > 0.245 && a < 0.48 ? 1 + 0.75 * smooth(0.3, -1, Math.sin(t)) : 1;
        e.col.push(...(mul(col, lit) as Rgb), 0.12);
        e.uv.push(0, 0);
      }
    });
    for (let a = 0; a < rings.length - 1; a++)
      for (let k = 0; k < N; k++) {
        const i = a * (N + 1) + k;
        e.idx.push(i, i + N + 1, i + N + 2, i, i + N + 2, i + 1);
      }
    for (const [ax, ay, rad] of [
      [-0.24, 0.27, 0.0038],
      [0.2, -0.2, 0.0017],
    ] as const) {
      // painted catchlights keep the gaze alive in shade
      const n = norm([ax, ay, 1]),
        u = norm(cross([0, 1, 0], n)),
        v = cross(n, u),
        b = e.pos.length / 3,
        p0 = add(c, mul(n, R * 1.012));
      e.pos.push(...p0);
      e.nor.push(...n);
      e.col.push(1, 1, 1, 0.1);
      e.uv.push(0, 0);
      for (let k = 0; k <= 10; k++) {
        const t = (k / 10) * 6.28318;
        e.pos.push(...add(p0, add(mul(u, Math.cos(t) * rad), mul(v, Math.sin(t) * rad))));
        e.nor.push(...n);
        e.col.push(1, 1, 1, 0.1);
        e.uv.push(0, 0);
        if (k) e.idx.push(b, b + k, b + k + 1);
      }
    }
    append(eyes, rigid(e, j));
    // upper lid: spherical patch hinged on the eye's x axis, lash tube along its edge
    const { w, up, tilt } = eyeShape(s),
      Ru = (w * w + up * up) / (2 * up),
      lj = m === 1 ? BI.lidL : BI.lidR,
      l = emptyMesh(),
      RL = R + 0.001,
      W = w + 0.0035,
      cols = 18,
      rows = 7;
    const edge = (x: number): number => {
      const u = clamp(x, -w, w);
      return Math.sqrt(Math.max(0, Ru * Ru - u * u)) + up - Ru - 0.0036 + x * Math.tan(tilt) * 1.0;
    };
    const at = (x: number, k: number, rad: number): V3 => {
      const phiR = Math.sqrt(rad * rad - x * x),
        th = Math.asin(clamp(edge(x) / phiR, -0.95, 0.95)) + k;
      return [x * m, phiR * Math.sin(th), phiR * Math.cos(th)];
    };
    for (let b = 0; b <= rows; b++)
      for (let a = 0; a <= cols; a++) {
        const x = -W + (2 * W * a) / cols,
          p = at(x, (b / rows) * 1.15, RL);
        l.pos.push(...add(c, p));
        l.nor.push(...norm(p));
        l.col.push(...mixRgb(mul(skinC, 0.62) as Rgb, skinC, Math.min(1, b / 3)), 0.6);
        l.uv.push(0, 0);
      }
    for (let b = 0; b < rows; b++)
      for (let a = 0; a < cols; a++) {
        const i = b * (cols + 1) + a,
          t = i + cols + 1;
        if (m === 1) l.idx.push(i, i + 1, t + 1, i, t + 1, t);
        else l.idx.push(i, t + 1, i + 1, i, t, t + 1);
      }
    const pts: V3[] = [];
    for (let a = 0; a <= 14; a++) {
      const x = -W + 0.002 + (2 * W - 0.002) * (a / 14);
      pts.push(add(c, at(x, 0.0, R + 0.0034 + 0.0016 * (a / 14))));
    }
    if (s.face.lash > 0.6) {
      const e2 = pts[pts.length - 1];
      pts.push(add(e2, [0.0045 * m, 0.0035, -0.004]));
    }
    append(
      l,
      sweep(pts, {
        seg: 18,
        sides: 5,
        width: (t) =>
          (0.0012 + 0.0028 * smooth(0, 0.75, t) * s.face.lash + 0.0006) * (t > 0.9 ? mix(1, 0.15, (t - 0.9) / 0.1) : 1),
        thick: () => 0.0013,
        up: (_t, p) => norm(sub(p, c)),
        color: lashC,
        rough: 0.7,
      }),
    );
    append(lids, rigid(l, lj));
  }
  return { eyes, lids };
}

// ---- expressive face: lips, teeth, brows with morph targets --------------------
export const MORPHS = ['grin', 'laugh', 'oh', 'sad', 'browUp', 'browAngry', 'browSad'] as const;
interface Mouth {
  w: number;
  cy: number;
  uy: number;
  ly: number;
  teeth: number;
  th: number;
}
function buildFace(s: Spec, r: Rig, d: Sdf, skinC: Rgb, lip: Rgb): Mesh {
  const k = s.fem ? 1 : 1.1,
    L = s.face.lip,
    y0 = -0.0895;
  const shapes: Record<string, Mouth> = {
    base: { w: 0.0245 * k, cy: y0 + 0.0045, uy: y0 + 0.0005, ly: y0 - 0.0012, teeth: 0.1, th: 0.0056 * L },
    grin: { w: 0.0385 * k, cy: y0 + 0.014, uy: y0 + 0.006, ly: y0 - 0.0125, teeth: 0.9, th: 0.0042 * L },
    laugh: { w: 0.032 * k, cy: y0 + 0.0115, uy: y0 + 0.0085, ly: y0 - 0.024, teeth: 0.4, th: 0.0042 * L },
    oh: { w: 0.0135 * k, cy: y0, uy: y0 + 0.0085, ly: y0 - 0.0125, teeth: 0.02, th: 0.0052 * L },
    sad: { w: 0.0225 * k, cy: y0 - 0.0065, uy: y0 + 0.0015, ly: y0 - 0.0008, teeth: 0.1, th: 0.005 * L },
  };
  const N = 20,
    maroon = hex('#3a0f12'),
    tongue = hex('#b2504c'),
    ivory = hex('#f5eee2');
  const project = (x: number, y: number, o: number): V3 => [x, y, surfaceZ(d, x, y) + o];
  const mouthPts = (M: Mouth): V3[] => {
    const out: V3[] = [],
      yu = (u: number) =>
        M.cy +
        (M.uy - M.cy) * (1 - u * u) +
        0.0011 * Math.exp(-((Math.abs(u) - 0.22) ** 2) * 60) * (M.uy - M.ly < 0.01 ? 1 : 0.4),
      yl = (u: number) => M.cy + (M.ly - M.cy) * (1 - Math.abs(u) ** 2.3);
    for (let b = 0; b <= 4; b++)
      for (let a = 0; a <= N; a++) {
        const u = (a / N) * 2 - 1;
        out.push(project(u * M.w, mix(yu(u), yl(u), b / 4), 0.0006));
      }
    for (let b = 0; b <= 2; b++)
      for (let a = 0; a <= N; a++) {
        const u = ((a / N) * 2 - 1) * 0.94;
        const top = yu(u),
          bot = mix(top, yl(u), M.teeth);
        out.push(project(u * M.w, mix(top, bot, b / 2), 0.0013));
      }
    for (const upper of [true, false])
      for (let b = 0; b <= 5; b++)
        for (let a = 0; a <= N; a++) {
          const u = (a / N) * 2 - 1,
            taper = Math.pow(Math.max(0, 1 - u * u), 0.55),
            y = upper ? yu(u) : yl(u),
            th = M.th * (upper ? 0.85 : 1.1) * taper + 0.0004,
            ang = (b / 5) * Math.PI,
            off = (1 - Math.cos(ang)) * 0.5 * (th + 0.001) - 0.001,
            bulge = Math.sin(ang) * 0.0034 * (0.35 + 0.65 * taper) + 0.0003;
          out.push(project(u * M.w * 1.03, y + (upper ? off : -off), bulge));
        }
    return out;
  };
  const m = emptyMesh();
  const base = mouthPts(shapes.base);
  const grid = (b0: number, rows: number, flip = false) => {
    for (let b = 0; b < rows; b++)
      for (let a = 0; a < N; a++) {
        const i = b0 + b * (N + 1) + a,
          t = i + N + 1;
        if (flip) m.idx.push(i, i + 1, t + 1, i, t + 1, t);
        else m.idx.push(i, t, t + 1, i, t + 1, i + 1);
      }
  };
  base.forEach((p) => {
    m.pos.push(...p);
    m.nor.push(0, 0, 1);
    m.uv.push(0, 0);
  });
  const S = N + 1;
  for (let b = 0; b <= 4; b++)
    for (let a = 0; a <= N; a++) m.col.push(...(b >= 3 && Math.abs(a / N - 0.5) < 0.34 ? tongue : maroon), 0.5);
  for (let b = 0; b <= 2; b++)
    for (let a = 0; a <= N; a++) m.col.push(...(mul(ivory, 1 - 0.25 * Math.abs((a / N) * 2 - 1) ** 3) as Rgb), 0.25);
  for (let q = 0; q < 2; q++)
    for (let b = 0; b <= 5; b++)
      for (let a = 0; a <= N; a++)
        m.col.push(
          ...mixRgb(lip, skinC, (b === 5 ? 1 : b === 4 ? 0.4 : 0.06) * (s.fem ? 0.9 : 1) + (s.fem ? 0 : 0.22) * (b < 5 ? 1 : 0)),
          0.45,
        );
  grid(0, 4);
  grid(5 * S, 2);
  grid(8 * S, 5, true);
  grid(14 * S, 5);
  const nMouth = base.length,
    morphs: number[][] = MORPHS.map(() => []);
  MORPHS.forEach((n, t) => {
    const tgt = shapes[n] ? mouthPts(shapes[n]) : base;
    for (let i = 0; i < nMouth; i++) morphs[t].push(tgt[i][0] - base[i][0], tgt[i][1] - base[i][1], tgt[i][2] - base[i][2]);
  });
  // brows
  const bw = s.face.brow,
    hairC = hex(s.hairColor);
  const browPath = (m2: number, v: string): V3[] => {
    const P: [number, number][] = [
      [0.0165, 0.0215],
      [0.032, 0.0285],
      [0.05, 0.0325],
      [0.064, 0.029],
      [0.0755, 0.0185],
    ];
    return P.map(([x, y], i) => {
      const u = i / 4;
      let yy = y;
      if (v === 'browUp') yy += 0.0105;
      if (v === 'browAngry') yy += mix(-0.0105, 0.006, smooth(0, 0.7, u));
      if (v === 'browSad') yy += mix(0.011, -0.005, u);
      const xx = x * s.face.w - (v === 'browAngry' ? 0.003 * (1 - u) : 0);
      const p = project(xx, yy, 0),
        e = 0.002,
        g = norm([
          d(p[0] + e, p[1], p[2]) - d(p[0] - e, p[1], p[2]),
          d(p[0], p[1] + e, p[2]) - d(p[0], p[1] - e, p[2]),
          d(p[0], p[1], p[2] + e) - d(p[0], p[1], p[2] - e),
        ]),
        o = add(p, mul(g, 0.0022));
      return [o[0] * m2, o[1], o[2]];
    });
  };
  for (const sgn of [1, -1]) {
    const mk = (v: string) =>
      sweep(browPath(sgn, v), {
        seg: 14,
        sides: 7,
        width: (t) =>
          0.0052 *
          bw *
          (0.55 + 0.6 * Math.sin(Math.min(1, t * 1.5 + 0.16) * Math.PI * 0.62)) *
          (1 - 0.82 * smooth(0.55, 1, t)) *
          (s.fem ? 0.92 : 1),
        thick: (t) => 0.0034 * (1 - 0.4 * t),
        up: (_t, p) => norm([p[0] * 0.95, (p[1] - 0.03) * 0.4 + 0.012, p[2]]),
        color: hairC,
        rough: 0.7,
        ridges: 0,
      });
    const b = mk('base'),
      off = m.pos.length / 3;
    for (const key of ['pos', 'nor', 'col', 'uv'] as const) for (const v of b[key]) m[key].push(v);
    for (const i of b.idx) m.idx.push(i + off);
    MORPHS.forEach((n, t) => {
      const g = n.startsWith('brow') ? mk(n) : b;
      for (let i = 0; i < b.pos.length; i++) morphs[t].push(g.pos[i] - b.pos[i]);
    });
  }
  recomputeNormals(m, true, 0.2);
  for (let i = 0; i < nMouth; i++)
    if (m.nor[i * 3 + 2] < 0) {
      m.nor[i * 3] *= -1;
      m.nor[i * 3 + 1] *= -1;
      m.nor[i * 3 + 2] *= -1;
    }
  m.morphs = morphs;
  rigid(m, BI.head);
  return shift(m, r.C);
}

// ---- hair --------------------------------------------------------------------
export function buildHair(s: Spec, r: Rig, d: Sdf, q: number): Mesh {
  const out = emptyMesh(),
    base = hex(s.hairColor),
    hi = mul(base, 1.9) as Rgb,
    R = rng(s.id.length * 977 + s.id.charCodeAt(0)),
    ROUGH = 0.42;
  const cranium = ellipsoid([0, 0.034, -0.016], [0.096 * s.face.w, 0.112, 0.114]);
  const on = (x: number, y: number, z: number, o = 0.012): V3 => {
    const c: V3 = [0, 0.034, -0.016],
      n = norm([x, y, z]);
    let t = 0.06;
    for (let i = 0; i < 40; i++) {
      const p = add(c, mul(n, t));
      const v = cranium(...p) - o;
      if (Math.abs(v) < 1e-4) break;
      t -= v * 0.8;
    }
    return add(c, mul(n, t));
  }; // point on scalp by direction
  const lockC = (t: number, a: number): Rgb =>
    mixRgb(base, hi, 0.25 + 0.35 * Math.max(0, Math.sin(t * Math.PI)) * (0.5 + 0.5 * Math.cos(a * 3)));
  const hairW = (m: Mesh, w: (p: V3) => [number, number, number, number]) => {
    m.joints = [];
    m.weights = [];
    for (let i = 0; i < m.pos.length; i += 3) {
      const v = w([m.pos[i], m.pos[i + 1], m.pos[i + 2]]),
        t = v[0] + v[1] + v[2] + v[3];
      m.joints.push(BI.head, BI.hair1, BI.hair2, BI.hair3);
      m.weights.push(...v.map((k) => k / t));
    }
    return m;
  };
  const headW = (): [number, number, number, number] => [1, 0, 0, 0];
  const lock = (
    pts: V3[],
    w: number,
    th: number,
    o: {
      seg?: number;
      w0?: number;
      tip?: number;
      ridges?: number;
      twist?: number;
      up?: V3;
      soft?: (p: V3) => V3;
      bones?: (p: V3) => [number, number, number, number];
    } = {},
  ) => {
    const c: V3 = [0, 0.02, -0.01];
    const m = sweep(pts, {
      seg: Math.max(5, Math.round((o.seg ?? 12) * (q < 0.6 ? 0.4 : 1))),
      sides: q < 0.6 ? 5 : w > 0.024 ? 14 : 8,
      width: (t) => w * (mix(o.w0 ?? 0.5, 1, smooth(0, 0.35, t)) * (1 - (1 - (o.tip ?? 0.04)) * smooth(0.5, 1, t) ** 1.25)),
      thick: (t) => th * (mix(0.6, 1, smooth(0, 0.3, t)) * (1 - 0.9 * smooth(0.55, 1, t))),
      up: o.up ?? ((_t, p) => norm(sub(p, c))),
      ridges: q < 0.6 ? 0 : (o.ridges ?? 3),
      ridgeDepth: 0.11,
      twist: o.twist,
      color: lockC,
      rough: ROUGH,
    });
    for (let i = 0; i < m.pos.length; i += 3) {
      const p: V3 = [m.pos[i], m.pos[i + 1], m.pos[i + 2]],
        ctr = o.soft ? o.soft(p) : c,
        n0: V3 = [m.nor[i], m.nor[i + 1], m.nor[i + 2]],
        rad = norm(sub(p, ctr)),
        k = 0.38 * clamp(dot(n0, rad) + 0.35, 0, 1),
        n = norm(add(mul(n0, 1 - k), mul(rad, k)));
      m.nor[i] = n[0];
      m.nor[i + 1] = n[1];
      m.nor[i + 2] = n[2];
    } // volume normals keep clumps soft
    hairW(m, o.bones ?? headW);
    append(out, shift(m, r.C));
  };
  const cap = (
    front: number,
    side: number,
    nape: number,
    thick: number,
    groove: (x: number, y: number, z: number) => number,
    k = 1,
  ) => {
    // hairline: forehead height, temple height and nape height blended around the head
    const line = (x: number, z: number) => {
      const a = Math.atan2(Math.abs(x), z + 0.016);
      return a < 1.25 ? mix(front, side, smooth(0.25, 1.25, a)) : mix(side, nape, smooth(1.35, 2.5, a));
    };
    const shape = displace(offset(cranium, thick), groove);
    const f: Sdf = intersect(0.008, shape, (x, y, z) => (line(x, z) - y) * 0.75);
    const m = part(
      f,
      [-0.13, -0.13, -0.16],
      [0.13, 0.18, 0.13],
      q < 0.6 ? 0.0055 : 0.0038,
      (_p, n) => mixRgb(base, hi, 0.25 + 0.3 * Math.max(0, n[1])),
      ROUGH,
      Math.round(2600 * q * k),
    );
    hairW(m, headW);
    append(out, shift(m, r.C));
  };
  const sweptGroove = (target: V3, n: number, amp: number) => (x: number, y: number, z: number) => {
    const p = norm(sub([x, y, z], [0, 0.03, -0.016])),
      t = norm(target),
      u = norm(cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
      v = cross(t, u);
    return Math.cos(Math.atan2(dot(p, u), dot(p, v)) * n) * amp;
  };
  switch (s.hair) {
    case 'ponytail':
    case 'bun':
    case 'braid': {
      const tie: V3 = s.hair === 'ponytail' ? [0, 0.112, -0.098] : s.hair === 'bun' ? [0, 0.078, -0.128] : [0, -0.02, -0.125];
      cap(0.083, 0.005, -0.05, 0.0085, sweptGroove(sub(tie, [0, 0.03, -0.016]), 26, 0.0016), 1.15);
      for (const m of [1, -1]) {
        // parted fringe sweeping to the temples, then loose strands
        lock(
          [
            [0.006 * m, 0.118, 0.066],
            [0.028 * m, 0.108, 0.094],
            [0.06 * m, 0.078, 0.092],
            [0.086 * m, 0.036, 0.062],
            [0.099 * m, 0.0, 0.03],
          ],
          0.021,
          0.009,
          { tip: 0.2, w0: 0.6 },
        );
        lock(
          [
            [0.008 * m, 0.132, 0.03],
            [0.046 * m, 0.126, 0.056],
            [0.084 * m, 0.082, 0.05],
            [0.103 * m, 0.03, 0.018],
            [0.102 * m, -0.004, -0.012],
          ],
          0.024,
          0.008,
          { tip: 0.3, w0: 0.6 },
        );
        lock(
          [
            [0.066 * m, 0.072, 0.086],
            [0.093 * m, 0.03, 0.07],
            [0.101 * m, -0.02, 0.058],
            [0.098 * m, -0.062, 0.062],
            [0.108 * m, -0.088, 0.072],
          ],
          0.0085,
          0.0055,
          { ridges: 3, twist: 0.8 },
        );
        lock(
          [
            [0.09 * m, 0.03, 0.045],
            [0.107 * m, -0.02, 0.04],
            [0.103 * m, -0.065, 0.036],
            [0.113 * m, -0.097, 0.046],
          ],
          0.0065,
          0.0045,
          { ridges: 3, twist: -0.8 },
        );
      }
      lock(
        [
          [0.0, 0.122, 0.07],
          [-0.012, 0.139, 0.09],
          [-0.04, 0.13, 0.112],
          [-0.062, 0.1, 0.116],
        ],
        0.006,
        0.004,
        { ridges: 3 },
      );
      lock(
        [
          [0.006, 0.124, 0.062],
          [0.026, 0.144, 0.08],
          [0.052, 0.128, 0.1],
          [0.07, 0.096, 0.1],
        ],
        0.006,
        0.004,
        { ridges: 3 },
      );
      const red = hex(s.id === 'dara' ? '#c33b34' : s.id === 'maly' ? '#3f7f7a' : '#c49a3a');
      const axis: V3 = s.hair === 'ponytail' ? norm([0, 0.55, -0.83]) : s.hair === 'bun' ? [0, 0.25, -1] : [0, -0.8, -0.6];
      const tieM = part(
        torus(tie, axis, 0.024, 0.0115),
        add(tie, [-0.04, -0.04, -0.04]),
        add(tie, [0.04, 0.04, 0.04]),
        0.003,
        red,
        0.8,
        Math.round(360 * q),
      );
      hairW(tieM, headW);
      append(out, shift(tieM, r.C));
      if (s.hair === 'ponytail') {
        const bw = (p: V3): [number, number, number, number] => {
          const t = clamp((Math.hypot(p[1] - 0.112 > 0 ? 0 : p[1] - 0.112, p[2] + 0.098) - 0.01) / 0.26, 0, 1);
          return [
            Math.max(0, 1 - t * 9),
            smooth(0, 0.12, t) * (1 - smooth(0.25, 0.55, t)),
            smooth(0.25, 0.5, t) * (1 - smooth(0.6, 0.9, t)),
            smooth(0.58, 0.9, t),
          ];
        };
        const n = 17;
        for (let i = 0; i < n; i++) {
          const inner = i < 6,
            ring = inner ? 0.4 : 1,
            a = (i / (inner ? 6 : 11)) * Math.PI * 2 + 0.35,
            sx = Math.cos(a) * ring,
            sy = Math.sin(a) * ring,
            L = (inner ? 1 : 0.78) + R() * 0.3,
            wv = (R() - 0.5) * 0.03,
            sg = Math.sign(sx || 1);
          lock(
            [
              [sx * 0.008, 0.113 + sy * 0.008, -0.1],
              [sx * 0.04, 0.158 + sy * 0.028, -0.138 - 0.01 * ring],
              [sx * 0.08, 0.135 + sy * 0.045, -0.205 - sy * 0.014],
              [sx * 0.094 + wv, 0.04 + sy * 0.03, -0.25 - sy * 0.03],
              [sx * 0.078 - wv, -0.055 * L, -0.25 - sy * 0.03],
              [sx * 0.086 + wv * 1.5, -0.145 * L, -0.226 - sy * 0.03],
              [sx * 0.06 - wv, -0.215 * L, -0.246 - sy * 0.03],
              [sx * 0.075 + sg * 0.03, -0.24 * L, -0.27 - R() * 0.035],
            ],
            0.041 * (0.85 + R() * 0.35),
            0.032,
            {
              seg: 24,
              soft: (p) => [0, p[1] + (p[1] > 0.1 ? -0.05 : 0.02), p[1] > 0.1 ? -0.16 : -0.225],
              w0: 0.24,
              tip: 0.06,
              ridges: 3,
              twist: (R() - 0.5) * 1.4,
              up: [sx + 0.001, sy * 0.6, -0.35],
              bones: bw,
            },
          );
        }
      } else if (s.hair === 'bun') {
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * 6.283,
            c: V3 = [0, 0.082, -0.158];
          const P = (t: number, rr: number, z: number): V3 => [
            c[0] + Math.cos(a + t) * rr,
            c[1] + Math.sin(a + t) * rr,
            c[2] + z,
          ];
          lock(
            [P(0, 0.018, 0.022), P(0.5, 0.036, 0.012), P(1.2, 0.041, -0.008), P(2.1, 0.028, -0.026), P(3, 0.006, -0.032)],
            0.021,
            0.014,
            { w0: 0.6, tip: 0.3, up: [Math.cos(a + 1), Math.sin(a + 1), -0.5] },
          );
        }
      } else {
        const bw = (p: V3): [number, number, number, number] => {
          const t = clamp((-0.02 - p[1]) / 0.27, 0, 1);
          return [
            Math.max(0, 1 - t * 8),
            smooth(0, 0.15, t) * (1 - smooth(0.3, 0.6, t)),
            smooth(0.3, 0.55, t) * (1 - smooth(0.65, 0.95, t)),
            smooth(0.65, 0.95, t),
          ];
        };
        for (let st = 0; st < 3; st++) {
          const pts: V3[] = [];
          for (let i = 0; i <= 22; i++) {
            const t = i / 22,
              a = t * 15 + (st * Math.PI * 2) / 3;
            pts.push([
              Math.cos(a) * 0.0135 * (1 - t * 0.45),
              -0.03 - t * 0.235,
              -0.13 - 0.012 * Math.sin(t * 3) + Math.sin(a * 2) * 0.0075,
            ]);
          }
          lock(pts, 0.0145, 0.0125, { seg: 44, w0: 0.9, tip: 0.5, ridges: 3, up: [0, 0, -1], bones: bw });
        }
        lock(
          [
            [0, -0.255, -0.134],
            [0.006, -0.285, -0.132],
            [-0.004, -0.315, -0.14],
          ],
          0.013,
          0.011,
          { bones: () => [0, 0, 0, 1], up: [0, 0, -1] },
        );
      }
      break;
    }
    case 'bob': {
      cap(0.09, 0.02, -0.055, 0.01, sweptGroove([0.25, 1, 0.1], 30, 0.0014));
      const bw = (p: V3): [number, number, number, number] => {
        const t = clamp((0.02 - p[1]) / 0.15, 0, 1);
        return [1 - t * 0.85, smooth(0, 0.3, t) * 0.3, smooth(0.25, 0.65, t) * 0.5, smooth(0.6, 1, t) * 0.8];
      };
      const crown: V3 = [0.022, 0.15, 0.0];
      const n = 20;
      for (let i = 0; i < n; i++) {
        const a = mix(1.02, Math.PI * 2 - 1.02, i / (n - 1)),
          sx = Math.sin(a),
          sz = Math.cos(a),
          len = -0.098 - 0.012 * Math.cos(a) + R() * 0.014,
          out2 = 1 + R() * 0.1;
        const S = (k: number, y: number): V3 => [sx * 0.113 * k * s.face.w, y, sz * 0.125 * k - 0.018];
        lock(
          [
            add(crown, [sx * 0.012, -0.004, sz * 0.012]),
            S(0.72, 0.126),
            S(1.0, 0.06),
            S(1.06, -0.01),
            S(1.04, -0.065),
            add(S(1.16 * out2, len), [0, 0, 0]),
          ],
          0.029,
          0.013,
          { w0: 0.35, tip: 0.1, seg: 14, bones: bw },
        );
      }
      // side-swept fringe from a left part
      lock(
        [
          [0.034, 0.142, 0.036],
          [0.014, 0.128, 0.086],
          [-0.03, 0.104, 0.112],
          [-0.082, 0.07, 0.084],
          [-0.117, 0.02, 0.03],
        ],
        0.027,
        0.013,
        { w0: 0.5, tip: 0.35 },
      );
      lock(
        [
          [0.034, 0.144, 0.03],
          [0.0, 0.14, 0.072],
          [-0.05, 0.11, 0.088],
          [-0.102, 0.05, 0.05],
          [-0.118, -0.03, 0.014],
          [-0.124, -0.092, 0.03],
        ],
        0.029,
        0.014,
        { w0: 0.5, tip: 0.1, bones: bw },
      );
      lock(
        [
          [0.036, 0.14, 0.04],
          [0.056, 0.118, 0.078],
          [0.095, 0.07, 0.062],
          [0.116, 0.0, 0.024],
          [0.118, -0.06, 0.014],
          [0.128, -0.1, 0.034],
        ],
        0.026,
        0.013,
        { w0: 0.5, tip: 0.1, bones: bw },
      );
      lock(
        [
          [0.03, 0.14, 0.05],
          [0.0, 0.12, 0.1],
          [-0.03, 0.082, 0.114],
          [-0.056, 0.05, 0.106],
        ],
        0.012,
        0.007,
        { ridges: 3 },
      );
      const clip = subtract(0.001, box([0, 0, 0], [0.021, 0.0088, 0.004], 0.003), box([0, 0, 0], [0.0135, 0.0036, 0.01], 0.001)); // gold clip on her left temple
      const cm = part(clip, [-0.03, -0.015, -0.01], [0.03, 0.015, 0.01], 0.0013, hex('#dba522'), 0.3, Math.round(500 * q));
      const n0 = norm([0.72, 0.42, 0.56]),
        u0 = norm(cross([0, 1, 0.25], n0)),
        v0 = cross(n0, u0),
        c0 = add(on(0.72, 0.28, 0.6, 0.02), [0.017, 0.012, 0.012]);
      for (let i = 0; i < cm.pos.length; i += 3) {
        const p: V3 = [cm.pos[i], cm.pos[i + 1], cm.pos[i + 2]],
          w = add(c0, add(add(mul(u0, p[0] * 0.9 + p[1] * 0.3), mul(v0, p[1] * 0.95 - p[0] * 0.3)), mul(n0, p[2])));
        cm.pos[i] = w[0];
        cm.pos[i + 1] = w[1];
        cm.pos[i + 2] = w[2];
      }
      recomputeNormals(cm, true, 0.5);
      hairW(cm, headW);
      append(out, shift(cm, r.C));
      break;
    }
    case 'forelock':
    case 'side':
    case 'crop': {
      const big = s.hair === 'forelock' ? 1 : s.hair === 'side' ? 0.62 : 0.42;
      cap(0.084, 0.02, -0.055, 0.009, (x, y, z) => noise3(x * 90, y * 22, z * 90) * 0.0022);
      const bw = (p: V3): [number, number, number, number] => {
        const t = smooth(0.03, 0.15, p[2]) * smooth(0.02, 0.1, p[1]) * smooth(-0.06, 0.05, p[0]);
        return [1 - t * 0.5, t * 0.3, t * 0.4, t * 0.25];
      };
      const rows = 4,
        per = 7;
      for (let i = 0; i < rows; i++)
        for (let k = 0; k < per; k++) {
          // layered rows combed from her/his right to left, rolling over the brow
          const x0 = mix(-0.082, 0.07, k / (per - 1)),
            z0 = mix(0.066, -0.095, i / (rows - 1)),
            a = on(x0 * 1.0, 0.11 - Math.abs(x0) * 0.35, z0 + 0.016, 0.006),
            lift = big * (0.022 + R() * 0.014) * (1 - i * 0.16),
            fw = (i === 0 ? 0.05 : 0.03) * (0.6 + big * 0.7);
          const u = 1 - 0.55 * (k / (per - 1)),
            b = add(a, [(0.018 + 0.012 * big) * u, lift, fw * 0.5]),
            c = add(a, [0.046 * (0.7 + big * 0.5) * u, lift * 0.9, fw]),
            e = add(a, [
              (0.064 * (0.7 + big * 0.5) + R() * 0.008) * u,
              lift * 0.1 - (i === 0 ? 0.03 * big : 0.014),
              fw * (i === 0 ? 0.86 : 1.02) + R() * 0.008,
            ]);
          lock([a, b, c, e], 0.027 + 0.005 * R(), 0.0165, { w0: 0.6, tip: 0.22, seg: 10, bones: bw, twist: 0.5 * big });
        }
      if (big === 1) {
        lock(
          [
            [-0.045, 0.118, 0.07],
            [-0.012, 0.15, 0.106],
            [0.036, 0.138, 0.134],
            [0.074, 0.094, 0.126],
            [0.07, 0.05, 0.106],
          ],
          0.028,
          0.019,
          { bones: bw, seg: 14, twist: 0.6 },
        );
        lock(
          [
            [-0.066, 0.106, 0.056],
            [-0.046, 0.138, 0.094],
            [-0.008, 0.128, 0.126],
            [0.022, 0.09, 0.126],
            [0.02, 0.058, 0.113],
          ],
          0.024,
          0.016,
          { bones: bw, seg: 14, twist: 0.5 },
        );
        lock(
          [
            [0.01, 0.13, 0.06],
            [0.05, 0.148, 0.09],
            [0.09, 0.116, 0.094],
            [0.108, 0.064, 0.076],
            [0.1, 0.024, 0.064],
          ],
          0.028,
          0.019,
          { bones: bw, seg: 14, twist: 0.6 },
        );
      }
      for (const m of [1, -1]) {
        for (let i = 0; i < 4; i++) {
          const z = 0.04 - i * 0.036,
            a = on(m, 0.55, z * 6, 0.006);
          lock(
            [
              a,
              add(a, [m * 0.013, -0.02, -0.004]),
              add(a, [m * 0.0115, -0.05, -0.012]),
              add(a, [m * 0.003, -0.075 + 0.01 * i, -0.018]),
            ],
            0.02,
            0.01 * (0.6 + big * 0.5),
            { w0: 0.6, tip: 0.1, seg: 8 },
          );
        }
        lock(
          [
            [0.092 * m, 0.03, 0.028],
            [0.1 * m, -0.006, 0.026],
            [0.096 * m, -0.036, 0.028],
          ],
          0.008,
          0.005,
          { tip: 0.2, seg: 6, ridges: 3 },
        );
      }
      for (let i = 0; i < 6; i++) {
        const x = (i / 5 - 0.5) * 0.13,
          a = on(x, 0.02, -0.11, 0.006);
        lock([add(a, [0, 0.045, 0.004]), a, add(a, [x * 0.1, -0.04, 0.008]), add(a, [x * 0.12, -0.072, 0.012])], 0.019, 0.01, {
          w0: 0.6,
          tip: 0.1,
          seg: 7,
          up: [0, 0, -1],
        });
      }
      break;
    }
    case 'curls': {
      cap(0.086, 0.028, -0.045, 0.01, () => 0);
      const N = q < 0.6 ? 70 : 104;
      for (let i = 0; i < N; i++) {
        const y = 1 - (i / N) * 1.32,
          a = i * 2.39996,
          rad = Math.sqrt(Math.max(0, 1 - y * y)),
          dir: V3 = [Math.cos(a) * rad, y, Math.sin(a) * rad],
          p = on(...dir, 0.014);
        const front = dir[2] > 0.1;
        if (p[1] < (front ? 0.086 - 0.02 * smooth(0.5, 0.9, Math.abs(dir[0])) : Math.abs(dir[0]) > 0.6 ? 0.02 : -0.045)) continue;
        const u = norm(cross(dir, [R() - 0.5, R() - 0.5, R() - 0.5])),
          v = cross(dir, u),
          sz = 0.0145 + R() * 0.005,
          h = 0.012 + R() * 0.008,
          pts: V3[] = [];
        for (let k = 0; k <= 7; k++) {
          const t = k / 7,
            an = t * 6.6 + R() * 0.2,
            rr = sz * (1 - t * 0.55);
          pts.push(add(p, add(add(mul(u, Math.cos(an) * rr), mul(v, Math.sin(an) * rr)), mul(dir, h * t + 0.002))));
        }
        lock(pts, 0.0112, 0.0105, { seg: q < 0.6 ? 7 : 11, w0: 0.8, tip: 0.3, ridges: 0 });
      }
      break;
    }
  }
  return out;
}
export { segs, shift, skin, smin };
