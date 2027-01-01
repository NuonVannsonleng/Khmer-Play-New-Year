export const RULES = {
  time: 20,
  line: 1.5,
  draw: 0.08,
  pulseStart: 3.0,
  pulseEnd: 3.7,
  perfect: 0.065,
  good: 0.13,
  mass: 1.0,
  drag: 2.5,
  pull: 0.34,
  staminaPull: 0.02,
  staminaMiss: 0.085,
  staminaRest: 0.17,
  surgeNeed: 6,
  surgeTime: 1.0,
  surgeGain: 2.3,
  assistQ: 0.62,
} as const;
/** Time of visible pulse n. The tempo eases up, so the phase is integrated in closed form. */
export function pulseTime(n: number) {
  const a = (RULES.pulseEnd - RULES.pulseStart) / (2 * RULES.time),
    b = RULES.pulseStart;
  return (-b + Math.sqrt(b * b + 4 * a * n)) / (2 * a);
}
export const pulsePhase = (t: number) => RULES.pulseStart * t + ((RULES.pulseEnd - RULES.pulseStart) / (2 * RULES.time)) * t * t;
export const grade = (err: number, wide = 0) =>
  Math.abs(err) <= RULES.perfect + wide ? 1 : Math.abs(err) <= RULES.good + wide ? 0.66 : 0;
/** Win beats draw beats loss. Within a result, an earlier crossing or greater final ground wins. */
export function rankKey(r: { marker: number; at: number }) {
  const res = r.marker > RULES.draw ? 2 : r.marker < -RULES.draw ? 0 : 1;
  const edge =
    Math.abs(r.marker) >= RULES.line ? (res === 2 ? 1 + (RULES.time - r.at) : -1 - (RULES.time - r.at)) : r.marker / RULES.line;
  return res * 100 + edge;
}
