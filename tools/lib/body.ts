import {
  type LoftKey,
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
  loft,
  loftAt,
  mix,
  mul,
  noise3,
  norm,
  smooth,
  sphere,
  sub,
  subtract,
  symX,
  union,
} from './sdf';
import { type Mesh, type Rgb, append, emptyMesh, hex, mixRgb, part, rigid, skin, sweep } from './mesh';
import { BI, type Rig, segs } from './skeleton';
import type { Spec } from './specs';

const CLOTH = 0.92,
  SKIN = 0.56,
  SHOE = 0.62;
const sideNames = (b: string[], s: 'L' | 'R') => b.map((n) => n + s);
const both = (b: string[]) => [...sideNames(b, 'L'), ...sideNames(b, 'R')];
const flip = (m: Mesh): Mesh => {
  const o: Mesh = { ...emptyMesh(), pos: [...m.pos], nor: [...m.nor], col: [...m.col], uv: [...m.uv], idx: [] };
  for (let i = 0; i < o.pos.length; i += 3) {
    o.pos[i] *= -1;
    o.nor[i] *= -1;
  }
  for (let i = 0; i < m.idx.length; i += 3) o.idx.push(m.idx[i], m.idx[i + 2], m.idx[i + 1]);
  return o;
};
const fold =
  (amp: number, fy: number, fx: number, mask: (y: number) => number): Sdf =>
  (x, y, z) => {
    const m = mask(y);
    return m <= 0
      ? 0
      : (noise3(x * fx + y * 6, y * fy + Math.abs(x) * 8, z * fx) * 0.75 +
          noise3(x * fx * 2.1, y * fy * 1.8, z * fx * 2.1 + 7) * 0.25) *
          amp *
          m;
  };

export function torsoKeys(s: Spec, r: Rig, o: number): LoftKey[] {
  const sh = s.shoulder,
    wa = s.waist,
    d = s.depth,
    f = s.fem ? 1 : 0,
    t = r.ty,
    h = s.hip;
  return [
    [t(0.84), 0, -0.004, 0.142 * h + o, 0.108 * d + o],
    [t(0.92), 0, -0.004, 0.132 * h + o, 0.1 * d + o],
    [t(1.0), 0, 0, mix(0.112, 0.106, f) * wa + o, 0.086 * d + o],
    [t(1.07), 0, 0.002, mix(0.113, 0.097, f) * wa + o, 0.084 * d + o],
    [t(1.16), 0, 0.004, 0.113 * mix(wa, sh, 0.6) + o, 0.094 * d + o, 2.15],
    [t(1.225), 0, 0, 0.118 * sh + o, 0.09 * d + o, 2.25],
    [t(1.268), 0, -0.008, 0.108 * sh + o, 0.072 * d + o, 2.1],
    [t(1.298), 0, -0.014, 0.08 * sh + o, 0.058 * d + o],
    [t(1.325), 0, -0.016, 0.052 + o, 0.05 + o],
  ];
}
const armPoint = (r: Rig, t: number): V3 =>
  t <= 1
    ? add(r.J.upperArmL, mul(sub(r.J.foreArmL, r.J.upperArmL), t))
    : add(r.J.foreArmL, mul(sub(r.J.handL, r.J.foreArmL), t - 1));

export function buildBody(s: Spec, r: Rig, q: number): { body: Mesh; krama: Mesh } {
  const body = emptyMesh(),
    krama = emptyMesh(),
    T = r.ty,
    L = r.ly,
    J = r.J,
    skinC = hex(s.skin),
    blush = hex(s.blush),
    sh = s.shoulder;
  const tri = (n: number) => Math.round(n * q),
    cell = (h: number) => (q < 0.6 ? h * 1.35 : h);
  const put = (m: Mesh, names: string[], pw = 4, sm = 6) => append(body, skin(m, segs(s, r, names), pw, sm));
  const putPair = (m: Mesh, names: string[], pw = 4, sm = 6) => {
    put(m, sideNames(names, 'L'), pw, sm);
    put(flip(m), sideNames(names, 'R'), pw, sm);
  };
  const torsoB = ['hips', 'spine', 'chest', 'neck', ...both(['clavicle', 'upperArm'])];

  // ---- neck and collarbone skin
  const neckR = s.fem ? 0.0385 : 0.05 * mix(1, sh, 0.4);
  const neck = union(
    0.045,
    cone([0, T(1.28), -0.016], [0, J.head[1] + 0.035, 0.004], neckR * 1.14, neckR),
    (() => {
      const f = loft(torsoKeys(s, r, -0.007), 0.03);
      return f;
    })(),
  );
  const collarX = s.top === 'overshirt' ? 0.1 : 0.085,
    collarY = s.top === 'polo' ? T(1.228) : T(1.25); // only what an open collar can show; hidden skin would poke through bent cloth
  put(
    part(
      intersect(0.002, neck, (x, y) => Math.max(collarY - y, Math.abs(x) - collarX)),
      [-0.13, collarY - 0.01, -0.14],
      [0.13, J.head[1] + 0.08, 0.14],
      cell(0.0055),
      (p) => mixRgb(skinC, mul(skinC, 0.72) as Rgb, 0.6 * smooth(J.head[1] - 0.045, J.head[1] + 0.02, p[1])),
      SKIN,
      tri(700),
    ),
    ['chest', 'neck', 'head', 'clavicleL', 'clavicleR'],
  );

  // ---- arm + hand, sculpted as one piece
  const A = J.upperArmL,
    E = J.foreArmL,
    W = J.handL,
    lm = s.limb,
    h = r.hand;
  const sleeveT = { tee: 0.56, stripe: 0.72, polo: 0.56, overshirt: 0.86 }[s.top];
  const muscle = s.fem ? 0.9 : 1;
  const arm = union(
    0.03,
    cone(armPoint(r, 0.25), E, 0.0405 * lm, 0.033 * lm),
    cone(E, W, 0.033 * lm, 0.0235 * mix(1, lm, 0.6)),
    ellipsoid(
      add(armPoint(r, 1.28), [0.004, 0, 0.004]),
      [0.036 * lm * muscle, 0.072, 0.036 * lm],
      Math.atan2(r.armDir[0], -r.armDir[1]),
    ),
    ellipsoid(
      add(armPoint(r, 0.52), [0, 0, 0.008]),
      [0.036 * lm * muscle, 0.075, 0.041 * lm * muscle],
      Math.atan2(r.armDir[0], -r.armDir[1]),
    ),
  );
  const F = r.armDir,
    P = r.palm,
    at = (f: number, p: number, z: number): V3 => add(W, add(add(mul(F, f * h), mul(P, p * h)), [0, 0, z * h]));
  const palmBox = box([0, 0, 0], [0.0335 * h, 0.046 * h, 0.0125 * h], 0.0125 * h);
  const palm: Sdf = (x, y, z) => {
    const v = sub([x, y, z], at(0.047, 0, 0));
    return palmBox(v[2], dot(v, F), dot(v, P));
  };
  let hand = union(
    0.014,
    palm,
    cone(at(-0.01, 0, 0), at(0.03, 0, 0), 0.0225 * h, 0.021 * h),
    ellipsoid(at(0.034, 0.0075, 0.022), [0.014 * h, 0.026 * h, 0.014 * h], 0.4),
    ellipsoid(at(0.04, 0.0065, -0.02), [0.011 * h, 0.028 * h, 0.012 * h], 0.4),
  );
  const fg = (n: string) => {
    const f = r.fingers[n];
    return union(0.004, cone(f.a, f.b, f.r, f.r * 0.95), cone(f.b, f.c, f.r * 0.96, f.r * 0.84));
  };
  let four = fg('index');
  for (const n of ['middle', 'ring', 'pinky']) four = union(0.0022, four, fg(n));
  hand = union(0.009, hand, four);
  hand = union(0.014, hand, fg('thumb'));
  const armHand = union(0.016, arm, hand),
    tipY = Math.min(...Object.values(r.fingers).map((f) => f.c[1])) - 0.03,
    maxX = Math.max(...Object.values(r.fingers).map((f) => f.c[0])) + 0.03;
  const knuckle = (p: V3) => {
    let k = 0;
    for (const n of ['index', 'middle', 'ring', 'pinky', 'thumb']) {
      const f = r.fingers[n];
      k = Math.max(
        k,
        smooth(0.016, 0.004, Math.hypot(...sub(p, f.a))) * 0.28,
        smooth(0.02, 0.003, Math.hypot(...sub(p, f.c))) * 0.3,
      );
    }
    return k;
  };
  const palmTone = (_p: V3, n: V3) => smooth(0.15, 0.85, dot(n, P));
  const sleeveIn = armPoint(r, sleeveT - 0.13),
    armSkin: Sdf = (x, y, z) => Math.max(armHand(x, y, z), (sleeveIn[0] - x) * r.armDir[0] + (sleeveIn[1] - y) * r.armDir[1]);
  const armM = part(
    armSkin,
    [A[0] - 0.05, tipY, -0.09],
    [maxX, A[1], 0.11],
    cell(0.0031),
    (p, n) => {
      const c = mixRgb(
        skinC,
        blush,
        Math.max(knuckle(p), 0.22 * smooth(0.05, 0.015, Math.hypot(...sub(p, add(E, [0, 0, -0.03]))))),
      );
      return dot(sub(p, W), F) > 0.005 ? mixRgb(c, hex('#dba27d'), 0.55 * palmTone(p, n)) : c;
    },
    SKIN,
    tri(2500),
  );
  const fingerBones = ['thumb1', 'thumb2', 'index1', 'index2', 'middle1', 'middle2', 'ring1', 'ring2', 'pinky1', 'pinky2'];
  putPair(armM, ['upperArm', 'foreArm', 'hand', ...fingerBones], 5, 3);

  // ---- tops
  const armAxis = (t0: number, t1: number, r0: number, r1: number) => cone(armPoint(r, t0), armPoint(r, t1), r0, r1);
  const loose = s.top === 'overshirt' ? 0.021 : s.top === 'stripe' ? 0.016 : 0.009,
    tucked = s.top === 'tee' ? s.fem : s.top === 'polo';
  const hemY = tucked ? T(s.sash ? 1.005 : 0.985) : s.top === 'overshirt' ? T(0.845) : T(0.9);
  const sleeveR = (s.top === 'tee' ? 0.0485 : s.top === 'polo' ? 0.0495 : s.top === 'stripe' ? 0.055 : 0.054) * mix(1, lm, 0.75);
  const cutPlane = (t: number): Sdf => {
    const c = armPoint(r, t),
      n = r.armDir;
    return (x, y, z) => (Math.abs(x) - c[0]) * n[0] + (y - c[1]) * n[1] + (z - c[2]) * n[2];
  };
  const makeTop = (o: number, hem: number, neckHole: Sdf, openFront: boolean): { outer: Sdf; f: Sdf } => {
    let keys = torsoKeys(s, r, o);
    if (!tucked)
      keys = keys.map((k) => {
        const low = smooth(T(1.06), T(0.95), k[0]);
        return k[0] < T(1.1)
          ? ([
              k[0],
              k[1],
              mix(k[2], -0.008, low),
              Math.max(
                k[3],
                0.122 * mix(s.waist, sh, 0.35) + o,
                mix(0, 0.158 * s.hip + (s.top === 'overshirt' ? 0.022 : 0.006), low),
              ),
              Math.max(k[4], 0.097 * s.depth + o, mix(0, 0.132 * s.depth + (s.top === 'overshirt' ? 0.02 : 0.006), low)),
              k[5],
            ] as LoftKey)
          : k;
      });
    if (tucked)
      keys = keys.map((k) =>
        k[0] < T(1.1) && k[0] > T(0.95) ? ([k[0], k[1], k[2], k[3] + 0.008, k[4] + 0.008, k[5]] as LoftKey) : k,
      ); // blouse over the waistband
    keys[0][0] = Math.min(keys[0][0], hem - 0.02);
    const bust = s.fem
      ? symX(ellipsoid([0.045, T(1.175), 0.05], [0.05 + o * 0.5, 0.048, 0.048 + o * 0.5]))
      : symX(ellipsoid([0.052 * sh, T(1.2), 0.046 * s.depth], [0.052 * sh, 0.044, 0.045 * s.depth + o * 0.4]));
    const torso = union(0.05, loft(keys, 0.03), bust),
      sl = intersect(
        0.002,
        symX(armAxis(0.0, sleeveT + 0.25, sleeveR + o * 0.5, sleeveR * 1.1 + o * 0.5)),
        symX(cutPlane(sleeveT)),
      );
    let g = union(0.035, torso, sl, symX(sphere(add(A, [-0.014, -0.004, 0]), 0.047 * mix(1, lm, 0.8) + o * 0.5)));
    g = displace(
      g,
      fold(0.0062, 24, 9, (y) => 0.35 + 0.65 * Math.max(smooth(T(1.1), T(1.0), y), smooth(T(1.2), T(1.28), y) * 0.5)),
    );
    const outer = g;
    let f: Sdf = intersect(0.004, g, (_x, y) => hem - y);
    f = subtract(
      0.003,
      f,
      symX(
        intersect(
          0.002,
          armAxis(-0.1, sleeveT + 0.4, sleeveR * 0.88 + o * 0.5 - 0.007, sleeveR * 1.1 + o * 0.5 - 0.0075),
          (x, y, z) => -cutPlane(sleeveT - 0.3)(x, y, z),
        ),
      ),
    );
    if (!tucked) {
      const inner = loft(
        keys.map((k) => [k[0] - 0.005, k[1], k[2], k[3] - 0.009, k[4] - 0.009, k[5]] as LoftKey),
        0.005,
      );
      f = subtract(
        0.003,
        f,
        intersect(0.01, inner, (_x, y) => y - (openFront ? T(1.24) : hem + 0.07)),
      );
    }
    return { outer, f: subtract(0.006, f, neckHole) };
  };
  const bMin: V3 = [-0.42, T(0.8), -0.2],
    bMax: V3 = [0.42, T(1.37), 0.21];
  const topC = hex(s.topColor),
    top2 = hex(s.top2),
    nB: V3 = [0, T(1.3), -0.012];
  const clothShade =
    (c: Rgb) =>
    (p: V3, n: V3): Rgb =>
      mul(c, 0.9 + 0.12 * n[1] + 0.05 * noise3(p[0] * 30, p[1] * 30, p[2] * 30)) as Rgb;
  const collarBand = (outer: Sdf, hole: Sdf, col: Rgb) =>
    part(
      subtract(
        0.002,
        intersect(
          0.002,
          (x, y, z) => outer(x, y, z) - 0.0028,
          (x, y, z) => -outer(x, y, z) - 0.007,
          (x, y, z) => hole(x, y, z) - 0.0125,
        ),
        hole,
      ),
      [-0.14, T(1.22), -0.13],
      [0.14, T(1.37), 0.15],
      cell(0.0036),
      col,
      CLOTH,
      tri(620),
    );
  const sleeveBand = (col: Rgb, t0: number, t1: number, o: number, outer: Sdf) =>
    part(
      intersect(
        0.001,
        (x, y, z) => outer(x, y, z) - o,
        (x, y, z) => -outer(x, y, z) - 0.006,
        cutPlane(t1),
        (x, y, z) => -cutPlane(t0)(x, y, z),
        (x) => armPoint(r, 0.1)[0] - x,
      ),
      [A[0] - 0.02, E[1] - 0.12, -0.13],
      [E[0] + 0.13, A[1] + 0.05, 0.13],
      cell(0.0042),
      col,
      CLOTH,
      tri(420),
    );
  const upper = ['clavicle', 'upperArm', 'foreArm'];

  if (s.top === 'tee' || s.top === 'stripe') {
    const rx = s.fem ? 0.06 : 0.064 * mix(1, sh, 0.3),
      hole = ellipsoid([0, T(1.345), 0.012], [rx, 0.05, 0.078]);
    const { f, outer } = makeTop(loose, hemY, hole, false);
    put(part(f, bMin, bMax, cell(0.0048), clothShade(topC), CLOTH, tri(3300)), torsoB, 4, 7);
    put(collarBand(outer, hole, s.top === 'tee' ? top2 : (mul(topC, 0.93) as Rgb)), ['chest', 'neck', 'clavicleL', 'clavicleR']);
    putPair(sleeveBand(s.top === 'tee' ? top2 : topC, sleeveT - 0.1, sleeveT + 0.005, 0.0028, outer), upper);
    if (s.top === 'stripe')
      put(
        part(
          intersect(
            0.001,
            (x, y, z) => outer(x, y, z) - 0.0034,
            (x, y, z) => -outer(x, y, z) - 0.006,
            (_x, y) => Math.abs(y - T(1.168)) - 0.036,
            (x) => Math.abs(x) - 0.117 * mix(s.waist, sh, 0.6) - 0.002,
          ),
          [-0.28, T(1.11), -0.19],
          [0.28, T(1.23), 0.2],
          cell(0.0048),
          clothShade(top2),
          CLOTH,
          tri(1000),
        ),
        torsoB,
        4,
        7,
      );
  } else if (s.top === 'polo') {
    const hole = union(
      0.01,
      ellipsoid([0, T(1.345), 0.01], [0.061, 0.05, 0.072]),
      intersect(0, ellipsoid([0, T(1.3), 0.085], [0.021, 0.055, 0.05]), (_x, _y, z) => 0.02 - z),
    );
    const { f, outer } = makeTop(loose, hemY, hole, false);
    put(part(f, bMin, bMax, cell(0.0048), clothShade(topC), CLOTH, tri(3300)), torsoB, 4, 7);
    for (const [a, b] of [
      [sleeveT - 0.19, sleeveT - 0.135],
      [sleeveT - 0.07, sleeveT + 0.004],
    ] as const)
      putPair(sleeveBand(top2, a, b, 0.0024, outer), upper);
    const ring = ellipsoid([0, T(1.345), 0.01], [0.061, 0.05, 0.072]),
      notch: Sdf = (x, y, z) => Math.max((0.011 + Math.max(0, T(1.325) - y) * 0.42 - Math.abs(x)) * 0.9, -z); // collar leaves hug the shirt surface
    const leafOpen = (d0: number, d1: number, lift: number): Sdf =>
      subtract(
        0.002,
        intersect(
          0.002,
          (x, y, z) => outer(x, y, z) - lift - 0.009 * smooth(0.034, 0, ring(x, y, z)),
          (x, y, z) => -outer(x, y, z) - 0.002,
          (x, y, z) => ring(x, y, z) - d1,
          (x, y, z) => d0 - ring(x, y, z),
          notch,
        ),
        ring,
      );
    const cn = ['chest', 'neck', 'clavicleL', 'clavicleR'],
      c0: V3 = [-0.17, T(1.2), -0.15],
      c1: V3 = [0.17, T(1.39), 0.17];
    put(part(leafOpen(-0.01, 0.0345, 0.0062), c0, c1, cell(0.0034), mul(topC, 1.05) as Rgb, CLOTH, tri(1200)), cn);
    put(part(leafOpen(0.0285, 0.0335, 0.0076), c0, c1, cell(0.0028), top2, CLOTH, tri(700)), cn);
    const frontZ = (y: number) => {
      let z = 0.24;
      for (let i = 0; i < 60; i++) {
        const v = outer(0, y, z);
        if (v < 2e-4) break;
        z -= v * 0.7;
      }
      return z;
    };
    for (let i = 0; i < 2; i++) {
      const y = T(1.235) - i * 0.033;
      put(
        part(
          ellipsoid([0, y, frontZ(y) + 0.001], [0.0058, 0.0058, 0.0032]),
          [-0.01, y - 0.01, frontZ(y) - 0.01],
          [0.01, y + 0.01, frontZ(y) + 0.01],
          0.002,
          top2,
          0.5,
          tri(70),
        ),
        ['chest'],
      );
    }
  } else {
    const teeHole = ellipsoid([0, T(1.335), 0.022], [0.066, 0.064, 0.082]);
    const tuck: Sdf = (_x, y) => 0.016 * (1 - smooth(T(1.022), T(1.05), y)); // slips inside the waistband, so the two never share a surface
    const tank = subtract(
      0.005,
      intersect(
        0.004,
        (
          (shape: Sdf): Sdf =>
          (x, y, z) =>
            shape(x, y, z) + tuck(x, y, z)
        )(
          displace(
            loft(torsoKeys(s, r, 0.004), 0.03),
            fold(0.004, 18, 8, () => 1),
          ),
        ),
        (_x, y) => T(0.985) - y,
      ),
      teeHole,
    );
    put(
      part(tank, [-0.26, T(0.97), -0.17], [0.26, T(1.36), 0.17], cell(0.0055), clothShade(top2), CLOTH, tri(1100)),
      torsoB,
      4,
      7,
    );
    const gap: Sdf = (x, y, z) => {
      const t = clamp((y - hemY) / (T(1.3) - hemY), 0, 1);
      return Math.max((Math.abs(x + 0.004) - mix(0.075, 0.046, smooth(0, 0.9, t))) * 0.9, -z);
    };
    const hole = union(0.01, ellipsoid([0, T(1.345), 0.012], [0.07, 0.056, 0.082]), gap);
    const { f, outer } = makeTop(loose, hemY, hole, true);
    const inner = loft(torsoKeys(s, r, loose - 0.0105), 0.02);
    put(
      part(
        subtract(
          0.002,
          f,
          intersect(0.002, inner, (x, y, z) => Math.max(Math.abs(x) - 0.13 * sh, -z - 0.02, y - T(1.27))),
        ),
        bMin,
        bMax,
        cell(0.0048),
        clothShade(topC),
        CLOTH,
        tri(4000),
      ),
      torsoB,
      4,
      7,
    );
    putPair(sleeveBand(mul(topC, 0.86) as Rgb, sleeveT - 0.24, sleeveT + 0.03, 0.0065, outer), upper);
    for (const m of [1, -1]) {
      const pts: V3[] = [];
      for (let i = 0; i <= 10; i++) {
        const a = mix(Math.PI, 0.5, i / 10);
        pts.push([
          Math.sin(a) * mix(0.067, 0.086, i / 10) * m,
          T(1.334) - Math.max(0, Math.cos(a)) * 0.04,
          nB[2] + 0.008 + Math.cos(a) * mix(0.062, 0.1, i / 10),
        ]);
      }
      put(
        sweep(pts, {
          seg: 20,
          sides: 8,
          width: (t) => mix(0.022, 0.034, smooth(0.5, 1, t)),
          thick: () => 0.005,
          up: (_t, p) => norm([p[0], 0.05, p[2] - nB[2]]),
          color: mul(topC, 1.08) as Rgb,
          rough: CLOTH,
        }),
        ['chest', 'neck', 'clavicleL', 'clavicleR'],
      );
    }
    for (let i = 0; i < 4; i++) {
      const y = mix(T(0.9), T(1.17), i / 3),
        t = clamp((y - hemY) / (T(1.3) - hemY), 0, 1),
        x = mix(0.075, 0.046, smooth(0, 0.9, t)) + 0.01;
      let z = 0.24;
      for (let k = 0; k < 60; k++) {
        const v = outer(x, y, z);
        if (v < 2e-4) break;
        z -= v * 0.7;
      }
      put(
        part(
          ellipsoid([x, y, z + 0.001], [0.005, 0.005, 0.003]),
          [x - 0.01, y - 0.01, z - 0.01],
          [x + 0.01, y + 0.01, z + 0.01],
          0.002,
          hex('#f0e2c8'),
          0.5,
          tri(60),
        ),
        ['hips', 'spine', 'chest'],
      );
    }
  }

  // ---- bottoms
  const hx = s.hip,
    H = J.thighL,
    K = J.shinL,
    An = J.footL,
    bw = mix(1, lm, 0.85),
    leg: LoftKey[] = [],
    cuffY = { joggers: L(0.27), shorts: L(0.5), culottes: L(0.3), track: 0.125 }[s.bottom];
  if (s.bottom === 'joggers')
    leg.push(
      [L(0.255), An[0], 0, 0.05, 0.053],
      [L(0.29), An[0], 0, 0.056, 0.06],
      [L(0.325), An[0], 0.002, 0.083, 0.087],
      [L(0.4), K[0] + 0.012, 0.004, 0.0945, 0.098],
      [L(0.52), K[0], 0.004, 0.091 * bw, 0.097],
      [L(0.7), H[0] + 0.008, 0, 0.097 * hx, 0.106],
      [L(0.86), H[0] - 0.012, -0.004, 0.084 * hx, 0.109],
      [T(0.95), 0.05, 0, 0.066 * hx, 0.085],
    );
  if (s.bottom === 'track')
    leg.push(
      [0.115, An[0], 0, 0.052, 0.056],
      [0.15, An[0], 0, 0.058, 0.062],
      [0.185, An[0], 0.003, 0.082, 0.088],
      [L(0.3), An[0], 0.002, 0.089 * bw, 0.095 * bw],
      [L(0.48), K[0], 0.006, 0.089 * bw, 0.097 * bw],
      [L(0.7), H[0] + 0.008, 0, 0.091 * hx * mix(1, lm, 0.25), 0.108 * s.depth],
      [L(0.86), H[0] - 0.012, -0.004, 0.082 * hx, 0.107 * s.depth],
      [T(0.95), 0.05, 0, 0.066 * hx, 0.085 * s.depth],
    );
  if (s.bottom === 'shorts')
    leg.push(
      [L(0.46), K[0] + 0.012, 0.004, 0.1, 0.104],
      [L(0.58), K[0] + 0.005, 0.002, 0.095, 0.101],
      [L(0.72), H[0] + 0.008, 0, 0.093 * hx, 0.105],
      [L(0.86), H[0] - 0.012, -0.004, 0.086 * hx, 0.107],
      [T(0.95), 0.05, 0, 0.066 * hx, 0.085],
    );
  if (s.bottom === 'culottes')
    leg.push(
      [L(0.26), An[0] + 0.045, 0, 0.138, 0.15],
      [L(0.4), An[0] + 0.03, 0, 0.127, 0.138],
      [L(0.6), K[0] + 0.018, 0, 0.112, 0.125],
      [L(0.76), H[0] + 0.012, 0, 0.097 * hx, 0.113],
      [L(0.86), H[0] - 0.012, -0.004, 0.088 * hx, 0.11],
      [T(0.95), 0.05, 0, 0.066 * hx, 0.085],
    );
  const legLoft = loft(leg, 0.012),
    pleats: Sdf = (x, y, z) => {
      if (s.bottom !== 'culottes') return 0;
      const [cx, cz] = loftAt(leg, y);
      const a = Math.atan2(z - cz, Math.abs(x) - cx);
      return Math.cos(a * 8 + noise3(a * 2, y * 4, 1) * 1.3) * 0.0085 * smooth(L(0.8), L(0.32), y);
    };
  const cuffed = s.bottom === 'joggers' || s.bottom === 'track',
    cy = s.bottom === 'track' ? 0.19 : L(0.33);
  const bunch: Sdf = (x, y, z) =>
    (cuffed
      ? Math.sin((y - cy) * 92 + noise3(x * 11, 3, z * 11) * 3.4) *
        0.0052 *
        smooth(cy + 0.15, cy + 0.03, y) *
        smooth(cy - 0.03, cy + 0.02, y)
      : 0) +
    noise3(x * 10 + 9, y * (cuffed ? 15 : 7), z * 10) * 0.0075 * smooth(L(0.86), L(0.66), y);
  const pelvis = loft(
    [
      [L(0.77), 0, -0.004, 0.118 * hx, 0.098 * s.depth],
      [L(0.86), 0, -0.006, 0.148 * hx, 0.113 * s.depth],
      [T(0.93), 0, -0.004, 0.139 * hx, 0.107 * s.depth],
      [T(1.0), 0, 0, 0.114 * mix(s.waist, hx, 0.4), 0.092 * s.depth],
      [T(1.035), 0, 0, 0.11 * s.waist, 0.089 * s.depth],
    ],
    0.006,
  );
  const seat = symX(ellipsoid([0.062 * hx, L(0.855), -0.052 * s.depth], [0.073 * hx, 0.078, 0.068 * s.depth]));
  let legs: Sdf = (x, y, z) => {
    const ax = Math.abs(x);
    return Math.max(legLoft(ax, y, z), 0.0025 * smooth(L(0.79), L(0.76), y) - ax);
  };
  legs = displace(legs, (x, y, z) => pleats(x, y, z) + bunch(x, y, z));
  let pants = union(0.035, pelvis, seat, legs);
  const split: Sdf = (x, y) => Math.max(0.003 - Math.abs(x), y - L(0.765)); // keep trouser legs separate meshes
  pants = (() => {
    const f = pants;
    return (x, y, z) => Math.max(f(x, y, z), y < L(0.765) ? 0.0025 - Math.abs(x) : -1);
  })();
  void split;
  const bottomOuter = pants;
  if (!cuffed) {
    const inner = symX(
      loft(
        leg.map((k) => [k[0] - 0.02 * (k[0] < L(0.5) ? 1 : 0), k[1], k[2], k[3] - 0.01, k[4] - 0.01] as LoftKey),
        0.004,
      ),
    );
    const innerP = displace(inner, (x, y, z) => pleats(x, y, z) + bunch(x, y, z));
    pants = subtract(
      0.002,
      intersect(0.003, pants, (_x, y) => cuffY - y),
      (x, y, z) => Math.max(innerP(x, y, z), y - (cuffY + 0.24)),
    );
  }
  const btC = hex(s.bottomColor),
    legB = ['hips', ...both(['thigh', 'shin'])];
  const crease = (p: V3, n: V3): Rgb =>
    mul(
      clothShade(btC)(p, n),
      1 - 0.3 * smooth(0.03, 0.004, Math.abs(p[0])) * smooth(L(0.5), L(0.75), p[1]) * smooth(L(0.95), L(0.85), p[1]),
    ) as Rgb;
  put(
    part(
      pants,
      [-0.36, Math.min(...leg.map((k) => k[0])) - 0.02, -0.2],
      [0.36, T(1.06), 0.2],
      cell(0.0056),
      crease,
      CLOTH,
      tri(s.bottom === 'culottes' ? 5200 : 4400),
    ),
    legB,
    4,
    9,
  );
  if (cuffed) {
    const [cyy, hh] = s.bottom === 'track' ? [0.13, 0.021] : [L(0.263), 0.021];
    const cf = displace(
      loft(
        [
          [cyy - hh, An[0], 0, 0.046, 0.049],
          [cyy, An[0], 0, 0.052, 0.056],
          [cyy + hh, An[0], 0, 0.053, 0.057],
        ],
        0.008,
      ),
      (x, _y, z) => Math.cos(Math.atan2(z, x - An[0]) * 22) * 0.0016,
    );
    putPair(
      part(
        cf,
        [An[0] - 0.08, cyy - 0.04, -0.08],
        [An[0] + 0.08, cyy + 0.04, 0.08],
        cell(0.0038),
        mul(btC, 0.86) as Rgb,
        CLOTH,
        tri(620),
      ),
      ['shin'],
    );
  }
  if (s.bottom2)
    for (const dz of [-0.0125, 0.0125])
      putPair(
        part(
          intersect(
            0.0008,
            (x, y, z) => bottomOuter(x, y, z) - 0.0016,
            (x, y, z) => -bottomOuter(x, y, z) - 0.006,
            (_x, _y, z) => Math.abs(z - dz - 0.002) - 0.0056,
            (x, y) =>
              loftAt(
                leg.slice().sort((a, b) => a[0] - b[0]),
                y,
              )[0] - x,
          ),
          [0.05, 0.14, -0.05],
          [0.36, T(1.0), 0.05],
          cell(0.0036),
          hex(s.bottom2),
          CLOTH,
          tri(520),
        ),
        ['thigh', 'shin'],
        4,
        6,
      );
  if (!s.sash) {
    const wb = loft(
      [
        [T(1.0), 0, 0, 0.1185 * mix(s.waist, hx, 0.4), 0.0965 * s.depth],
        [T(1.038), 0, 0, 0.114 * s.waist, 0.093 * s.depth],
      ],
      0.006,
    );
    if (tucked)
      put(
        part(
          displace(wb, (x, _y, z) => Math.cos(Math.atan2(z, x) * 40) * 0.0012),
          [-0.2, T(0.98), -0.16],
          [0.2, T(1.06), 0.16],
          cell(0.0045),
          mul(btC, 0.84) as Rgb,
          CLOTH,
          tri(700),
        ),
        ['hips', 'spine'],
      );
  }

  // ---- shins and shoes
  const calf = union(
    0.03,
    cone([K[0], K[1] + 0.05, 0.004], K, 0.06 * lm, 0.05 * lm),
    cone(K, [An[0], 0.085, -0.006], 0.049 * lm, 0.032 * mix(1, lm, 0.5)),
    ellipsoid([mix(K[0], An[0], 0.3), mix(K[1], 0.1, 0.3), -0.016], [0.045 * lm, 0.095, 0.044 * lm]),
    ellipsoid([K[0], K[1], 0.026], [0.033 * lm, 0.04, 0.028 * lm]),
  );
  const shinTop = cuffY + (cuffed ? 0.03 : 0.1);
  putPair(
    part(
      intersect(0.002, calf, (_x, y) => y - shinTop),
      [K[0] - 0.1, 0.05, -0.09],
      [K[0] + 0.12, shinTop + 0.01, 0.09],
      cell(0.0048),
      (p) => mixRgb(skinC, blush, 0.22 * smooth(0.05, 0.01, Math.hypot(p[0] - K[0], p[1] - K[1], p[2] - 0.05))),
      SKIN,
      tri(cuffed ? 420 : 900),
    ),
    ['thigh', 'shin', 'foot'],
    5,
    4,
  );
  const fx = An[0],
    fs = s.fem ? 1 : 1.1,
    shoeC = hex(s.shoe),
    soleC = hex(s.sole);
  const plan =
    (g: number): Sdf =>
    (x, _y, z) => {
      const a = Math.max(0, Math.min(1, (z + 0.036 * fs) / (0.15 * fs))),
        cx = fx + 0.005 * Math.sin(a * 3),
        rad = mix(0.0405, 0.0505, smooth(0, 0.8, a)) * fs;
      return Math.hypot(x - cx, z - (-0.036 * fs + a * 0.15 * fs)) - rad - g;
    };
  const sole = intersect(0.008, plan(0.0025), (_x, y, z) => Math.abs(y - 0.0155 - 0.004 * smooth(0.1, 0.2, z)) - 0.0155);
  const upperS: Sdf = (() => {
    const b = union(
      0.05,
      ellipsoid([fx, 0.052, -0.034 * fs], [0.0395 * fs, 0.062, 0.0465 * fs]),
      ellipsoid([fx + 0.002, 0.034, 0.1 * fs], [0.0485 * fs, 0.0375, 0.0665 * fs]),
      cone([fx, 0.082, 0.004], [fx + 0.002, 0.045, 0.085 * fs], 0.04 * fs, 0.037 * fs),
    );
    return subtract(
      0.006,
      intersect(0.004, b, plan(-0.0005), (_x, y) => 0.02 - y),
      cone([fx, 0.108, -0.014], [fx, 0.2, -0.03], 0.037 * fs, 0.06),
    );
  })();
  const sMin: V3 = [fx - 0.08, -0.005, -0.1],
    sMax: V3 = [fx + 0.08, 0.14, 0.2],
    footB = ['foot', 'toe'];
  putPair(
    part(sole, sMin, sMax, cell(0.0044), (p) => mul(soleC, p[1] < 0.004 ? 0.75 : 1) as Rgb, SHOE, tri(520)),
    footB,
  );
  putPair(
    part(upperS, sMin, sMax, cell(0.0042), (p) => mul(shoeC, 0.9 + 0.1 * smooth(0.02, 0.05, p[1])) as Rgb, SHOE, tri(1100)),
    footB,
  );
  putPair(
    part(
      intersect(
        0.002,
        (x, y, z) => upperS(x, y, z) - 0.0022,
        (x, y, z) => -upperS(x, y, z) - 0.006,
        (_x, _y, z) => z + 0.052 * fs,
        (_x, y) => Math.abs(y - 0.072) - 0.031,
      ),
      sMin,
      sMax,
      cell(0.0042),
      hex(s.heel),
      SHOE,
      tri(240),
    ),
    footB,
  );
  const topZ = (x: number, z: number) => {
    let y = 0.14;
    for (let i = 0; i < 60; i++) {
      const v = upperS(x, y, z);
      if (v < 2e-4) break;
      y -= v * 0.7;
    }
    return y;
  };
  const lace = hex(s.lace),
    laceM = emptyMesh();
  for (let i = 0; i < 4; i++) {
    const z = 0.042 + i * 0.0185,
      pts: V3[] = [-1, -0.5, 0, 0.5, 1].map((u) => {
        const x = fx + u * 0.0215,
          zz = (z + (i % 2 ? 1 : -1) * u * 0.0045) * fs;
        return [x, topZ(x, zz) + 0.0018, zz];
      });
    append(laceM, sweep(pts, { seg: 7, sides: 5, width: () => 0.0042, thick: () => 0.0028, color: lace, rough: 0.8 }));
  }
  for (const u of [-1, 1]) {
    const z = 0.037 * fs,
      pts: V3[] = [
        [0, 0.004, 0],
        [u * 0.014, 0.014, 0.004],
        [u * 0.026, 0.008, 0.013],
        [u * 0.016, 0.003, 0.014],
        [0.0, 0.004, 0.004],
      ].map(([a, b, c]) => [fx + a, topZ(fx, z) + b, z + c]);
    append(laceM, sweep(pts, { seg: 10, sides: 5, width: () => 0.0032, thick: () => 0.0024, color: lace, rough: 0.8 }));
  }
  putPair(laceM, footB, 4, 0);

  // ---- kramas: textured separately so the weave keeps real UVs
  const cellSz = 0.021,
    band = (y: number, off: number, tiltX: number, w: number, tiltZ = 0.0) => {
      const pts: V3[] = [];
      for (let i = 0; i <= 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const rx = 0.116 * mix(s.waist, hx, 0.4) + off,
          rz = 0.0965 * s.depth + off;
        pts.push([Math.sin(a) * rx, y + Math.sin(a) * tiltX + Math.cos(a) * tiltZ, Math.cos(a) * rz]);
      }
      return sweep(pts, {
        seg: 48,
        sides: 10,
        width: () => w,
        thick: () => 0.0068,
        up: (_t, p) => norm([p[0], 0.1, p[2]]),
        color: [1, 1, 1],
        rough: CLOTH,
        cap: false,
        uvScale: [Math.round((w * 4.2) / cellSz), Math.round(0.72 / cellSz)],
        ridges: 2,
        ridgeDepth: 0.05,
      });
    };
  if (s.sash) {
    append(krama, skin(band(T(1.026), 0.0125, -0.004, 0.03), segs(s, r, ['hips', 'spine']), 4, 3));
    append(krama, skin(band(T(0.996), 0.0145, -0.012, 0.027, -0.005), segs(s, r, ['hips', 'spine']), 4, 3));
    const k = J.sash1;
    const tails: [V3[], number][] = [
      [
        [
          k,
          add(k, [0.012, -0.012, 0.024]),
          add(k, [0.018, -0.08, 0.036]),
          add(k, [0.022, -0.18, 0.04]),
          add(k, [0.03, -0.27, 0.036]),
          add(k, [0.046, -0.335, 0.044]),
        ],
        0.047,
      ],
      [
        [
          k,
          add(k, [0.022, -0.006, 0.02]),
          add(k, [0.05, -0.07, 0.022]),
          add(k, [0.082, -0.15, 0.02]),
          add(k, [0.118, -0.225, 0.016]),
        ],
        0.043,
      ],
    ];
    for (const [pts, w] of tails)
      append(
        krama,
        skin(
          sweep(pts, {
            seg: 22,
            sides: 12,
            width: (t) => w * mix(0.3, 1, smooth(0, 0.35, t)),
            thick: (t) => mix(0.011, 0.0042, smooth(0, 0.4, t)),
            up: [0.25, 0.1, 1],
            ridges: 5,
            ridgeDepth: 0.12,
            twist: 0.35,
            color: [1, 1, 1],
            rough: CLOTH,
            uvScale: [8, 15],
          }),
          segs(s, r, ['sash1', 'sash2', 'sash3']),
          4,
          2,
        ),
      );
    for (const [a, rad] of [
      [0.2, 0.026],
      [1.6, 0.0235],
    ] as const) {
      const pts: V3[] = [];
      for (let i = 0; i <= 12; i++) {
        const t = (i / 12) * Math.PI * 2;
        pts.push(
          add(k, [Math.cos(t) * rad * Math.cos(a) * 1.1, Math.sin(t) * rad, 0.02 + Math.cos(t) * rad * Math.sin(a) * 0.6]),
        );
      }
      append(
        krama,
        rigid(
          sweep(pts, {
            seg: 18,
            sides: 9,
            width: () => 0.0185,
            thick: () => 0.018,
            up: [0, 0, 1],
            color: [1, 1, 1],
            rough: CLOTH,
            cap: false,
            ridges: 4,
            ridgeDepth: 0.09,
            uvScale: [4, 6],
          }),
          BI.sash1,
        ),
      );
    }
  }
  if (s.neckKrama) {
    const pts: V3[] = [];
    for (let i = 0; i <= 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      pts.push([Math.sin(a) * 0.079, T(1.335) - Math.cos(a) * 0.022, -0.008 + Math.cos(a) * 0.088]);
    }
    append(
      krama,
      skin(
        sweep(pts, {
          seg: 36,
          sides: 10,
          width: () => 0.0225,
          thick: () => 0.0165,
          up: (_t, p) => norm([p[0], 0.05, p[2]]),
          color: [1, 1, 1],
          rough: CLOTH,
          cap: false,
          ridges: 4,
          ridgeDepth: 0.07,
          uvScale: [5, 24],
        }),
        segs(s, r, ['chest', 'neck']),
        4,
        3,
      ),
    );
    for (const [x, l] of [
      [0.03, 0.16],
      [-0.034, 0.21],
    ] as const)
      append(
        krama,
        skin(
          sweep(
            [
              [x * 0.4, T(1.31), 0.09],
              [x, T(1.28), 0.112 * s.depth + 0.008],
              [x * 1.3, T(1.28) - l * 0.5, 0.125 * s.depth + 0.008],
              [x * 1.45, T(1.28) - l, 0.124 * s.depth + 0.006],
            ],
            {
              seg: 12,
              sides: 10,
              width: (t) => mix(0.016, 0.037, smooth(0, 0.6, t)),
              thick: (t) => mix(0.012, 0.0045, t),
              up: [0, 0.1, 1],
              ridges: 5,
              ridgeDepth: 0.07,
              color: [1, 1, 1],
              rough: CLOTH,
              uvScale: [7, 9],
            },
          ),
          segs(s, r, ['chest', 'spine']),
          4,
          2,
        ),
      );
  }
  if (s.glasses) {
    const g = emptyMesh(),
      c = hex('#3a2a22');
    for (const m of [1, -1]) {
      const o = add(r.C, [0.046 * m * s.face.w, -0.01, 0.106]);
      const pts: V3[] = [];
      for (let i = 0; i <= 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        pts.push(add(o, [Math.cos(a) * 0.0325, Math.sin(a) * 0.0285, -0.006 * Math.cos(a) * m]));
      }
      append(
        g,
        sweep(pts, {
          seg: 28,
          sides: 6,
          width: () => 0.0024,
          thick: () => 0.0024,
          up: [0, 0, 1],
          color: c,
          rough: 0.35,
          cap: false,
        }),
      );
      append(
        g,
        sweep(
          [
            add(o, [0.0325 * m, 0.006, -0.006]),
            add(o, [0.05 * m, 0.006, -0.03]),
            add(o, [0.0545 * m, 0.002, -0.1]),
            add(o, [0.0545 * m, -0.012, -0.122]),
          ],
          { seg: 10, sides: 5, width: () => 0.0022, thick: () => 0.002, color: c, rough: 0.35 },
        ),
      );
    }
    append(
      g,
      sweep([add(r.C, [-0.0145, -0.002, 0.11]), add(r.C, [0, 0.003, 0.113]), add(r.C, [0.0145, -0.002, 0.11])], {
        seg: 6,
        sides: 5,
        width: () => 0.0022,
        thick: () => 0.0022,
        color: c,
        rough: 0.35,
      }),
    );
    append(body, rigid(g, BI.head));
  }
  void cross;
  return { body, krama };
}
