import { atan2, cos, sin } from '../core/dmath';
import { clamp, lerp } from '../core/rng';
import { STEP } from '../core/types';

/** Arcade values. Everything here is invented for this version; see docs/research.md for how people play. */
export const RULES = {
  pairs: 3,
  tag: 2,
  catch: 1,
  aimTime: 14,
  court: 3.55,
  lanes: [-1.65, 0, 1.65] as const,
  lineX: 4.35,
  maxAimZ: 2.3,
  halfWidth: 2.25,
  g: 9.8,
  vMin: 6.2,
  vMax: 10.2,
  elevMin: 4,
  elevMax: 58,
  launchDelay: 0.1,
  move: 3.0,
  ballR: 0.1,
  bodyR: 0.25,
  bodyH: 1.62,
  reach: 0.56,
  handFront: 0.34,
  handLow: 0.42,
  handHigh: 2.02,
  windowOpen: 0.03,
  windowClose: 0.34,
  windowAssist: 0.2,
  cooldown: 0.55,
  recover: 0.34,
  windup: 0.8,
} as const;
export interface Aim {
  z: number;
  elev: number;
  power: number;
}
export interface Ball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}
/** The throwing hand on the release frame, from the same pose the animation uses. */
export const launchPoint = (side: 1 | -1) => ({ x: -side * (RULES.court - 0.43), y: 1.55 });
/** side +1 throws toward +x. The preview and the live cloth both start here. */
export function launch(side: 1 | -1, fromZ: number, aim: Aim): Ball {
  const p = launchPoint(side),
    e = (clamp(aim.elev, RULES.elevMin, RULES.elevMax) * Math.PI) / 180,
    v = lerp(RULES.vMin, RULES.vMax, clamp(aim.power, 0, 1.6)),
    dist = RULES.lineX + RULES.court - 0.43,
    yaw = atan2(aim.z - fromZ, dist);
  return {
    x: p.x,
    y: p.y,
    z: fromZ,
    vx: side * v * cos(e) * cos(yaw),
    vy: v * sin(e),
    vz: v * cos(e) * sin(yaw),
  };
}
/** One solver for the dotted preview, the bots and live flight. wind is a sideways acceleration in m/s². */
export function stepBall(b: Ball, wind: number, dt = STEP) {
  b.x += b.vx * dt;
  b.y += b.vy * dt - 0.5 * RULES.g * dt * dt;
  b.z += b.vz * dt + 0.5 * wind * dt * dt;
  b.vy -= RULES.g * dt;
  b.vz += wind * dt;
}
export function trace(b0: Ball, wind: number, until: (b: Ball, t: number) => boolean): { b: Ball; t: number; path: number[] } {
  const b = { ...b0 },
    path: number[] = [b.x, b.y, b.z];
  let t = 0;
  while (t < 3 && !until(b, t)) {
    stepBall(b, wind);
    t += STEP;
    path.push(b.x, b.y, b.z);
  }
  return { b, t, path };
}
export const landing = (b0: Ball, wind: number) => trace(b0, wind, (b) => b.y <= RULES.ballR);
/** Where the cloth crosses the receiving line, or null when it drops short. */
export function crossing(b0: Ball, wind: number, x: number) {
  const s = Math.sign(b0.vx);
  const r = trace(b0, wind, (b) => b.y <= RULES.ballR || (b.x - x) * s >= 0);
  return r.b.y <= RULES.ballR ? null : r;
}
/** Closest approach between a moving point and a vertical body capsule, sub-stepped by the caller's tick. */
export function sweptBody(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  px: number,
  pz: number,
  r: number,
): number | null {
  const dx = bx - ax,
    dz = bz - az,
    fx = ax - px,
    fz = az - pz,
    A = dx * dx + dz * dz,
    B = 2 * (fx * dx + fz * dz),
    C = fx * fx + fz * fz - r * r;
  let t: number;
  if (C <= 0) t = 0;
  else {
    const D = B * B - 4 * A * C;
    if (A < 1e-9 || D < 0) return null;
    t = (-B - Math.sqrt(D)) / (2 * A);
    if (t < 0 || t > 1) return null;
  }
  const y = ay + (by - ay) * t;
  return y > 0.02 && y < RULES.bodyH + RULES.ballR ? t : null;
}
