export const RULES = {
  attempts: 3,
  seeds: 5,
  practiceSeeds: 3,
  radius: 0.1,
  thick: 0.036,
  laneX: [-1.25, 1.25] as const,
  throwZ: 2.35,
  rowZ: -1.0,
  spacing: 0.34,
  forward: 0.3,
  shallow: 0.13,
  vMin: 3.6,
  vMax: 8.2,
  pitch: 0.16,
  yawMax: 0.34,
  height: 0.24,
  tipAngle: 0.82,
  leave: 0.14,
  maxShot: 2.6,
  aimTime: 18,
  points: [100, 150, 200, 250, 250],
  settle: 0.55,
} as const;
/** Centre seed (មេក្លោង) stands forward of the flanking pairs, closer to the throw line. */
export function layout(n: number, lane: number, spacing: number = RULES.spacing): { x: number; z: number }[] {
  const half = (n - 1) / 2;
  return Array.from({ length: n }, (_, i) => {
    const k = i - half;
    return {
      x: lane + k * spacing,
      z: RULES.rowZ + (k === 0 ? RULES.forward : -Math.abs(k) * RULES.shallow + RULES.shallow),
    };
  });
}
export const pointsFor = (nth: number) => RULES.points[Math.min(nth, RULES.points.length - 1)];
