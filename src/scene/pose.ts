/** Poses are flat arrays in character space (metres on the 1.64 m reference body, facing +Z, their left is +X). */
export const P = {
  hip: 0,
  hipR: 3,
  sp: 6,
  hd: 9,
  lh: 12,
  rh: 15,
  le: 18,
  re: 21,
  lhf: 24,
  lhp: 27,
  lw: 30,
  rhf: 31,
  rhp: 34,
  rw: 37,
  lf: 38,
  rf: 43,
  lk: 48,
  rk: 49,
  lc: 50,
  rc: 51,
  ls: 52,
  rs: 53,
  lcl: 54,
  rcl: 55,
} as const;
export const POSE_SIZE = 56;
export type Pose = Float32Array;
type T3 = [number, number, number];
/** Authoring form. Angles are degrees. hip: offset from standing. Feet: x, lift, z, yaw, heel-lift pitch. */
export interface PoseDef {
  hip?: T3;
  hipR?: T3;
  sp?: T3;
  hd?: T3;
  lh?: T3;
  rh?: T3;
  le?: T3;
  re?: T3;
  lhd?: [T3, T3];
  rhd?: [T3, T3];
  lf?: [number, number, number, number, number];
  rf?: [number, number, number, number, number];
  lk?: number;
  rk?: number;
  lc?: number;
  rc?: number;
  ls?: number;
  rs?: number;
  lcl?: number;
  rcl?: number;
}
export const STAND: PoseDef = {
  hip: [0, -0.012, 0],
  hipR: [0, 0, 0],
  sp: [0, 0, 0],
  hd: [0, 0, 0],
  lh: [0.215, 0.845, 0.055],
  rh: [-0.215, 0.845, 0.055],
  le: [0.5, 0, -1],
  re: [-0.5, 0, -1],
  lf: [0.115, 0, 0.0, 10, 0],
  rf: [-0.115, 0, 0.0, -10, 0],
  lk: 6,
  rk: 6,
  lc: 0.28,
  rc: 0.28,
  ls: 0,
  rs: 0,
  lcl: 0,
  rcl: 0,
};
export function makePose(def: PoseDef, base: PoseDef = STAND): Pose {
  const d = { ...STAND, ...base, ...def },
    p = new Float32Array(POSE_SIZE);
  for (const k of ['hip', 'hipR', 'sp', 'hd', 'lh', 'rh', 'le', 're'] as const) p.set(d[k]!, P[k]);
  if (d.lhd) {
    p.set(d.lhd[0], P.lhf);
    p.set(d.lhd[1], P.lhp);
    p[P.lw] = 1;
  }
  if (d.rhd) {
    p.set(d.rhd[0], P.rhf);
    p.set(d.rhd[1], P.rhp);
    p[P.rw] = 1;
  }
  p.set(d.lf!, P.lf);
  p.set(d.rf!, P.rf);
  for (const k of ['lk', 'rk', 'lc', 'rc', 'ls', 'rs', 'lcl', 'rcl'] as const) p[P[k]] = d[k]!;
  return p;
}
export function lerpPose(a: Pose, b: Pose, t: number, out: Pose): Pose {
  const wl = a[P.lw],
    wl2 = b[P.lw],
    wr = a[P.rw],
    wr2 = b[P.rw];
  for (let i = 0; i < POSE_SIZE; i++) out[i] = a[i] + (b[i] - a[i]) * t;
  // wrist directions only blend where both poses author them
  for (const [f, w, x, y] of [
    [P.lhf, P.lw, wl, wl2],
    [P.rhf, P.rw, wr, wr2],
  ] as const) {
    if (x > 0.001 && y < 0.001) for (let i = 0; i < 6; i++) out[f + i] = a[f + i];
    else if (x < 0.001 && y > 0.001) for (let i = 0; i < 6; i++) out[f + i] = b[f + i];
    out[w] = x + (y - x) * t;
  }
  return out;
}
export function mirrorDef(d: PoseDef): PoseDef {
  const m = (v?: T3): T3 | undefined => v && [-v[0], v[1], v[2]],
    r = (v?: T3): T3 | undefined => v && [v[0], -v[1], -v[2]],
    f = (v?: PoseDef['lf']): PoseDef['lf'] => v && [-v[0], v[1], v[2], -v[3], v[4]],
    hd = (v?: [T3, T3]): [T3, T3] | undefined => v && [m(v[0])!, m(v[1])!];
  const o: PoseDef = {
    hip: m(d.hip),
    hipR: r(d.hipR),
    sp: r(d.sp),
    hd: r(d.hd),
    lh: m(d.rh),
    rh: m(d.lh),
    le: m(d.re),
    re: m(d.le),
    lhd: hd(d.rhd),
    rhd: hd(d.lhd),
    lf: f(d.rf),
    rf: f(d.lf),
    lk: d.rk,
    rk: d.lk,
    lc: d.rc,
    rc: d.lc,
    ls: d.rs,
    rs: d.ls,
    lcl: d.rcl,
    rcl: d.lcl,
  };
  for (const k of Object.keys(o) as (keyof PoseDef)[]) if (o[k] === undefined) delete o[k];
  return o;
}
export type Ease = 'lin' | 'io' | 'out' | 'in' | 'back' | 'snap';
export const ease = (e: Ease, t: number) => {
  switch (e) {
    case 'lin':
      return t;
    case 'io':
      return t * t * (3 - 2 * t);
    case 'out':
      return 1 - (1 - t) ** 3;
    case 'in':
      return t * t * t;
    case 'snap':
      return 1 - (1 - t) ** 5;
    case 'back': {
      const c = 1.45;
      return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
    }
  }
};
export interface Clip {
  dur: number;
  loop: boolean;
  keys: { t: number; pose: Pose; ease: Ease }[];
}
export const clip = (dur: number, loop: boolean, keys: [number, PoseDef, Ease?][], base?: PoseDef): Clip => ({
  dur,
  loop,
  keys: keys.map(([t, d, e]) => ({ t, pose: makePose(d, base), ease: e ?? 'io' })),
});
export function sampleClip(c: Clip, time: number, out: Pose): Pose {
  const K = c.keys;
  if (K.length === 1) {
    out.set(K[0].pose);
    return out;
  }
  const t = c.loop ? ((time % c.dur) + c.dur) % c.dur : Math.min(time, c.dur);
  let i = 0;
  while (i < K.length - 1 && K[i + 1].t <= t) i++;
  if (i === K.length - 1) {
    if (!c.loop) {
      out.set(K[i].pose);
      return out;
    }
    const a = K[i],
      b = K[0],
      span = c.dur - a.t + b.t;
    return lerpPose(a.pose, b.pose, span > 0 ? ease(b.ease, (t - a.t) / span) : 1, out);
  }
  if (t < K[0].t) {
    out.set(K[0].pose);
    return out;
  }
  const a = K[i],
    b = K[i + 1];
  return lerpPose(a.pose, b.pose, ease(b.ease, (t - a.t) / (b.t - a.t)), out);
}
