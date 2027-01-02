/**
 * The romvong (រាំវង់) around the fruit table where everyone arrives. Plain numbers, so phones and tests agree.
 *
 * From the sources in docs/research.md: men and women go round one circle with something decorated in the middle; three
 * steps forward, then the free foot taps back; the hand opposite the stepping foot is raised, left and right in turn; the
 * pace is neither slow nor fast. No source gives the direction or a tempo in numbers: counter-clockwise and 104 beats a
 * minute are our choice.
 */
export const TABLE = { x: 0, z: 5.6, r: 0.95 } as const;
export const BEAT = 60 / 104;
/** how far one step goes */ const STEP = 0.33;
/** two rings: friends fill the inner one first */
export const RINGS = [
  { r: 2.75, slots: 16 },
  { r: 3.95, slots: 20 },
] as const;
export const SLOTS = RINGS[0].slots + RINGS[1].slots;
/** The villagers hold every second place of the inner ring, except one that is always kept free for you. */
export const NPCS = 7;
export const npcSlot = (i: number) => 2 * (i + 1);
/** within this distance of the table you can join in */
export const REACH = 5.6;
/** Counted from the clock on the wall, so friends on other phones dance in step. */
export const beatsAt = (ms: number) => ms / 1000 / BEAT;

const smooth = (t: number) => t * t * (3 - 2 * t),
  mod = (a: number, n: number) => ((a % n) + n) % n;
/** Metres gone after this many beats: three steps, and a beat of rest for the tap. */
export function gone(b: number) {
  const bar = Math.floor(b / 4),
    q = b - bar * 4,
    i = Math.min(3, Math.floor(q)),
    f = q - i;
  return STEP * (bar * 3 + (i === 3 ? 3 : i + f * 0.45 + smooth(f) * 0.55));
}
export interface Spot2 {
  x: number;
  z: number;
  yaw: number;
}
const ringOf = (slot: number) =>
  slot < RINGS[0].slots ? { ...RINGS[0], i: slot } : { ...RINGS[1], i: (slot - RINGS[0].slots) % RINGS[1].slots };
/** Where the dancer of a place is now, looking along the circle with the table on the left. */
export function spotAt(slot: number, b: number): Spot2 {
  const { r, slots, i } = ringOf(slot),
    a = mod(gone(b) / r, Math.PI * 2) - (i / slots) * Math.PI * 2;
  return { x: TABLE.x + Math.sin(a) * r, z: TABLE.z + Math.cos(a) * r, yaw: a + Math.PI / 2 };
}
/** The free place nearest to someone who wants to join, or -1. */
export function freeSlot(x: number, z: number, b: number, taken: (slot: number) => boolean) {
  const npc = new Set(Array.from({ length: NPCS }, (_, i) => npcSlot(i)));
  for (const [from, to] of [
    [0, RINGS[0].slots],
    [RINGS[0].slots, SLOTS],
  ]) {
    let best = -1,
      bd = 1e9;
    for (let s = from; s < to; s++) {
      if (npc.has(s) || taken(s)) continue;
      const p = spotAt(s, b),
        // a place with room on both sides is worth a few steps more
        d = Math.hypot(p.x - x, p.z - z) + (s % 2 ? 4 : 0);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    if (best >= 0) return best;
  }
  return -1;
}
export interface Foot {
  x: number;
  z: number;
  /** off the ground */ y: number;
  /** degrees */ yaw: number;
  heel: number;
}
/**
 * The feet as the body sees them: left is +x, ahead is +z. A planted foot stays where it is on the ground while the body
 * passes over it, so nobody slides.
 */
export function feet(slot: number, b: number): { l: Foot; r: Foot } {
  const { r } = ringOf(slot),
    bar = Math.floor(b / 4),
    q = b - bar * 4,
    i = Math.min(3, Math.floor(q)),
    f = q - i,
    // the foot that begins changes with every bar
    leads = mod(bar, 2) === 0 ? 1 : 0,
    me = gone(b) - STEP * bar * 3,
    TAP = -0.12,
    // where each foot stands at the end of every beat, in steps from the start of the bar
    first = [TAP / STEP, 1, 1, 3, 3],
    second = [0, 0, 2, 2, 3 + TAP / STEP],
    foot = (lead: boolean, side: 1 | -1): Foot => {
      const w = lead ? first : second,
        from = w[i],
        to = w[i + 1],
        moves = from !== to,
        k = Math.min(1, f / 0.72),
        u = moves ? smooth(k) : 1,
        s = (from + (to - from) * u) * STEP,
        d = (s - me) / r,
        lat = 0.095 * side,
        rest = i === 3 && !lead ? 1 : i === 0 && lead ? 1 - u : 0,
        trail = Math.max(0, -(s - me) - 0.1) * 120;
      return {
        x: r - (r - lat) * Math.cos(d),
        z: (r - lat) * Math.sin(d),
        y: moves ? Math.sin(k * Math.PI) * 0.055 : 0,
        yaw: (d * 180) / Math.PI + side * 9,
        heel: Math.min(38, Math.max(trail, rest * 30 * (i === 3 ? u : 1))),
      };
    };
  // the right foot leads the even bars
  return { l: foot(leads === 0, 1), r: foot(leads === 1, -1) };
}
/** Which hand is up: 1 the left, -1 the right, gliding in between. The left goes up with the right foot. */
export function hands(b: number) {
  const SEQ = [1, -1, 1, 1, -1, 1, -1, -1],
    n = Math.floor(b),
    f = b - n,
    now = SEQ[mod(n, 8)],
    was = SEQ[mod(n - 1, 8)];
  return was + (now - was) * smooth(Math.min(1, f / 0.85));
}
