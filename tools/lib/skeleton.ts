import type { Spec } from './specs';
import { type V3, add, cross, mul, norm } from './sdf';
import type { BoneSeg } from './mesh';

export const BONES: [string, string | null][] = [
  ['root', null],
  ['hips', 'root'],
  ['spine', 'hips'],
  ['chest', 'spine'],
  ['neck', 'chest'],
  ['head', 'neck'],
  ['eyeL', 'head'],
  ['eyeR', 'head'],
  ['lidL', 'head'],
  ['lidR', 'head'],
  ['hair1', 'head'],
  ['hair2', 'hair1'],
  ['hair3', 'hair2'],
  ['sash1', 'hips'],
  ['sash2', 'sash1'],
  ['sash3', 'sash2'],
  ...(['L', 'R'] as const).flatMap((s): [string, string][] => [
    [`clavicle${s}`, 'chest'],
    [`upperArm${s}`, `clavicle${s}`],
    [`foreArm${s}`, `upperArm${s}`],
    [`hand${s}`, `foreArm${s}`],
    ...['thumb', 'index', 'middle', 'ring', 'pinky'].flatMap((f): [string, string][] => [
      [`${f}1${s}`, `hand${s}`],
      [`${f}2${s}`, `${f}1${s}`],
    ]),
    [`thigh${s}`, 'hips'],
    [`shin${s}`, `thigh${s}`],
    [`foot${s}`, `shin${s}`],
    [`toe${s}`, `foot${s}`],
  ]),
];
export const BI: Record<string, number> = Object.fromEntries(BONES.map(([n], i) => [n, i]));

export interface Rig {
  J: Record<string, V3>;
  C: V3;
  eye: V3;
  eyeR: number;
  ty: (y: number) => number;
  ly: (y: number) => number;
  armDir: V3;
  palm: V3;
  fingers: Record<string, { a: V3; b: V3; c: V3; r: number }>;
  hand: number;
}
const HIP = 0.86;
export function buildRig(s: Spec): Rig {
  const hipY = HIP * s.leg,
    ty = (y: number) => hipY + (y - HIP) * s.torso,
    ly = (y: number) => (y <= 0.1 ? y : 0.1 + (y - 0.1) * ((hipY - 0.1) / (HIP - 0.1)));
  const J: Record<string, V3> = {};
  J.root = [0, 0, 0];
  J.hips = [0, ty(0.93), 0];
  J.spine = [0, ty(1.0), -0.005];
  J.chest = [0, ty(1.13), -0.01];
  J.neck = [0, ty(1.325), -0.015];
  J.head = [0, ty(1.325) + 0.075, 0];
  const C: V3 = [0, J.head[1] + 0.1, 0.018];
  const eye: V3 = [0.0465 * s.face.w, -0.011, 0.0575],
    eyeR = 0.034;
  J.eyeL = J.lidL = add(C, eye);
  J.eyeR = J.lidR = add(C, [-eye[0], eye[1], eye[2]]);
  const hair: Record<string, V3[]> = {
    ponytail: [
      [0, 0.105, -0.1],
      [0, 0.07, -0.21],
      [0, -0.07, -0.25],
    ],
    forelock: [
      [0.01, 0.12, 0.03],
      [0.05, 0.13, 0.1],
      [0.075, 0.07, 0.12],
    ],
    bob: [
      [0, 0.04, -0.03],
      [0, -0.05, -0.03],
      [0, -0.11, -0.03],
    ],
    braid: [
      [0, -0.03, -0.11],
      [0, -0.13, -0.12],
      [0, -0.24, -0.115],
    ],
    bun: [
      [0, 0.07, -0.13],
      [0, 0.07, -0.17],
      [0, 0.07, -0.2],
    ],
    curls: [
      [0, 0.1, 0],
      [0, 0.14, 0],
      [0, 0.16, 0],
    ],
    crop: [
      [0, 0.1, 0],
      [0, 0.14, 0],
      [0, 0.16, 0],
    ],
    side: [
      [0.02, 0.12, 0.04],
      [0.05, 0.13, 0.08],
      [0.07, 0.1, 0.11],
    ],
  };
  hair[s.hair].forEach((p, i) => {
    J[`hair${i + 1}`] = add(C, p);
  });
  J.sash1 = [0.092 * s.hip, ty(1.0), 0.092];
  J.sash2 = [0.112 * s.hip, ty(0.9), 0.115];
  J.sash3 = [0.128 * s.hip, ty(0.79), 0.12];
  const armDir = norm([0.42, -0.907, 0.02]),
    palm = norm(cross([0, 0, -1], armDir)); // palm faces the thigh, thumb forward
  const hand = s.fem ? 1.08 : 1.18;
  const sh: V3 = [0.124 * s.shoulder, ty(1.262), -0.008];
  const el = add(sh, mul(armDir, 0.245 * s.torso)),
    wr = add(el, mul(armDir, 0.212 * s.torso));
  const fingers: Rig['fingers'] = {};
  const fdefs: [string, number, number, number, number, number][] = [
    // name, along, side(z), length, radius, fan
    ['index', 0.082, 0.0295, 0.066, 0.0108, 0.09],
    ['middle', 0.086, 0.0095, 0.073, 0.0112, 0.02],
    ['ring', 0.083, -0.0105, 0.067, 0.0106, -0.05],
    ['pinky', 0.075, -0.0295, 0.053, 0.0095, -0.13],
  ];
  for (const [n, al, side, l, r, fan] of fdefs) {
    const d = norm([armDir[0], armDir[1], armDir[2] + fan]);
    const a = add(wr, add(mul(armDir, al * hand), [0, 0, side * hand]));
    fingers[n] = { a, b: add(a, mul(d, l * 0.5 * hand)), c: add(a, mul(d, l * hand)), r: r * hand };
  }
  const td = norm(add(add(mul(armDir, 0.62), [0, 0, 0.72]), mul(palm, 0.32))),
    ta = add(wr, add(add(mul(armDir, 0.026 * hand), [0, 0, 0.026 * hand]), mul(palm, 0.006)));
  const td2 = norm(add(add(mul(armDir, 0.85), [0, 0, 0.45]), mul(palm, 0.25)));
  const tb = add(ta, mul(td, 0.04 * hand));
  fingers.thumb = { a: ta, b: tb, c: add(tb, mul(td2, 0.034 * hand)), r: 0.0132 * hand };
  for (const [side, m] of [
    ['L', 1],
    ['R', -1],
  ] as const) {
    const q = (p: V3): V3 => [p[0] * m, p[1], p[2]];
    J[`clavicle${side}`] = q([0.025, ty(1.285), -0.005]);
    J[`upperArm${side}`] = q(sh);
    J[`foreArm${side}`] = q(el);
    J[`hand${side}`] = q(wr);
    for (const [f, d] of Object.entries(fingers)) {
      J[`${f}1${side}`] = q(d.a);
      J[`${f}2${side}`] = q(d.b);
    }
    J[`thigh${side}`] = q([0.084 * s.hip, hipY, 0]);
    J[`shin${side}`] = q([0.098 * s.hip, ly(0.475), 0.006]);
    J[`foot${side}`] = q([0.112 * s.hip, 0.1, -0.006]);
    J[`toe${side}`] = q([0.112 * s.hip, 0.03, 0.095]);
  }
  return { J, C, eye, eyeR, ty, ly, armDir, palm, fingers, hand };
}

/** Skin-weight capsules. Radii are subtracted so wide bones (chest, hips) win against limbs. */
export function segs(s: Spec, r: Rig, names: string[]): BoneSeg[] {
  const J = r.J,
    end: Record<string, V3> = {
      hips: [0, r.ty(0.99), 0],
      spine: [0, r.ty(1.12), -0.005],
      chest: [0, r.ty(1.3), -0.01],
      neck: J.head,
      head: add(r.C, [0, 0.1, 0]),
      sash1: J.sash2,
      sash2: J.sash3,
      sash3: add(J.sash3, [0.01, -0.12, 0]),
    };
  const rad: Record<string, number> = {
    hips: 0.128 * s.hip,
    spine: 0.095 * s.waist,
    chest: 0.112 * s.shoulder,
    neck: 0.04,
    head: 0.09,
    clavicle: 0.03,
    upperArm: 0.034 * s.limb,
    foreArm: 0.032 * s.limb,
    hand: 0.02,
    thigh: 0.07 * s.limb,
    shin: 0.045,
    foot: 0.04,
    toe: 0.035,
  };
  return names.map((n) => {
    const side = /[LR]$/.test(n) ? n.slice(-1) : '',
      base = side ? n.slice(0, -1) : n,
      m = side === 'R' ? -1 : 1;
    let b = end[n];
    if (!b) {
      const next: Record<string, string> = {
        clavicle: 'upperArm',
        upperArm: 'foreArm',
        foreArm: 'hand',
        thigh: 'shin',
        shin: 'foot',
        foot: 'toe',
      };
      if (next[base]) b = J[next[base] + side];
      else if (base === 'hand') b = add(J[n], mul([r.armDir[0] * m, r.armDir[1], r.armDir[2]], 0.07 * r.hand));
      else if (base === 'toe') b = add(J[n], [0, 0, 0.07]);
      else {
        const f = r.fingers[base.slice(0, -1)];
        if (f) {
          const e = base.endsWith('1') ? f.b : f.c;
          b = [e[0] * m, e[1], e[2]];
        } else b = add(J[n], [0, -0.05, 0]);
      }
    }
    return { index: BI[n], a: n === 'hips' ? [0, r.ty(0.875), 0] : J[n], b, r: rad[base] ?? 0.006 };
  });
}
