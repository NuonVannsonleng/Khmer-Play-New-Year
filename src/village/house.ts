/** The family house you can climb into. The sculptor and the walking rules both read these numbers, so they always agree. */
export const HOUSE = {
  /** centre of the main room in the world, steps facing south */ x: 34,
  z: -21.6,
  /** half sizes of the main room */ hx: 4.6,
  hz: 2.7,
  /** floor height: high enough to walk underneath */ y: 2.3,
  wall: 2.25,
  /** covered porch along the front */ porch: 2.1,
  /** steps down from the porch */ stairX: 2.9,
  stairHalf: 0.85,
  run: 3.5,
  /** the doorway into the room, and the windows */ doorX: 2.9,
  doorHalf: 0.75,
} as const;
/** In house space: z grows toward the steps. */
export const PORCH_Z = HOUSE.hz + HOUSE.porch;

/** Free for everybody, from the sculpted kit. */
export const KIT_KINDS = ['table', 'stool', 'mat', 'bed', 'cabinet', 'flowers', 'lamp', 'hammock', 'fan', 'jar'] as const;
/** From the shop, where they are called home-<kind>. */
export const SHOP_KINDS = ['lantern', 'fish', 'drum', 'tv'] as const;
export const ITEM_KINDS = [...KIT_KINDS, ...SHOP_KINDS] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
/** r: how much room it takes. use: what pressing E next to it does. */
export const ITEMS: Record<ItemKind, { r: number; solid: boolean; use: 'sit' | 'lie' | 'light' | 'drum' | null; seat?: number }> =
  {
    table: { r: 0.62, solid: true, use: null },
    stool: { r: 0.26, solid: false, use: 'sit', seat: 0.34 },
    mat: { r: 0.8, solid: false, use: 'sit', seat: 0.02 },
    bed: { r: 0.85, solid: true, use: 'sit', seat: 0.46 },
    cabinet: { r: 0.5, solid: true, use: null },
    flowers: { r: 0.24, solid: true, use: null },
    lamp: { r: 0.2, solid: true, use: 'light' },
    hammock: { r: 0.9, solid: true, use: 'sit', seat: 0.5 },
    fan: { r: 0.26, solid: true, use: 'light' },
    jar: { r: 0.36, solid: true, use: null },
    lantern: { r: 0.3, solid: true, use: 'light' },
    fish: { r: 0.3, solid: true, use: null },
    drum: { r: 0.42, solid: true, use: 'drum' },
    tv: { r: 0.5, solid: true, use: 'light' },
  };
export interface Item {
  id: number;
  kind: ItemKind;
  /** in house space */ x: number;
  z: number;
  yaw: number;
  on?: boolean;
}
/** How the house looks the first time. */
export const FURNISHED: Item[] = [
  { id: 1, kind: 'mat', x: -0.9, z: 0.1, yaw: 0 },
  { id: 2, kind: 'table', x: -0.9, z: 0.1, yaw: 0 },
  { id: 3, kind: 'bed', x: -3.5, z: -1.5, yaw: 0 },
  { id: 4, kind: 'cabinet', x: 1.3, z: -2.2, yaw: 0 },
  { id: 5, kind: 'lamp', x: -2.2, z: -2.3, yaw: 0, on: true },
  { id: 6, kind: 'flowers', x: 2.3, z: -2.3, yaw: 0 },
  { id: 7, kind: 'fan', x: 4.1, z: -2.2, yaw: -0.7 },
  { id: 8, kind: 'hammock', x: -2.9, z: 3.75, yaw: 0 },
  { id: 9, kind: 'stool', x: 0.3, z: 3.9, yaw: 0.3 },
  { id: 10, kind: 'jar', x: 1.5, z: 4.2, yaw: 0 },
];
export const MAX_ITEMS = 24;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** What was saved on this device, with anything odd dropped. */
export function readItems(raw: unknown): Item[] {
  if (!Array.isArray(raw)) return FURNISHED.map((i) => ({ ...i }));
  const out: Item[] = [];
  for (const q of raw.slice(0, MAX_ITEMS)) {
    const i = q as Partial<Item> | null;
    if (!i || !ITEM_KINDS.includes(i.kind as ItemKind) || !num(i.x) || !num(i.z) || !num(i.yaw)) continue;
    if (!fits(i.kind as ItemKind, i.x, i.z)) continue;
    out.push({ id: out.length + 1, kind: i.kind as ItemKind, x: i.x, z: i.z, yaw: i.yaw, ...(i.on ? { on: true } : {}) });
  }
  return out;
}
/** Inside the room or on the porch, and not across the door, the steps or a wall. */
export function fits(kind: ItemKind, x: number, z: number) {
  const r = Math.min(ITEMS[kind].r, 0.45),
    H = HOUSE;
  if (Math.abs(x) > H.hx - r - 0.05) return false;
  const room = z > -H.hz + r + 0.02 && z < H.hz - r - 0.05,
    porch = z > H.hz + r + 0.1 && z < PORCH_Z - r - 0.1;
  if (!room && !porch) return false;
  const door = Math.abs(x - H.doorX) < H.doorHalf + r && Math.abs(z - H.hz) < 0.9 + r,
    steps = Math.abs(x - H.stairX) < H.stairHalf + r && z > PORCH_Z - 0.7 - r;
  return !door && !steps;
}
/** Close enough to anything already there to be in its way. Mats lie under things, so they never are. */
export function crowded(items: Item[], kind: ItemKind, x: number, z: number, but = -1) {
  if (kind === 'mat') return false;
  return items.some(
    (i) => i.id !== but && i.kind !== 'mat' && Math.hypot(i.x - x, i.z - z) < (ITEMS[i.kind].r + ITEMS[kind].r) * 0.72,
  );
}
export const toWorld = (x: number, z: number): [number, number] => [HOUSE.x + x, HOUSE.z + z];
export const toHouse = (x: number, z: number): [number, number] => [x - HOUSE.x, z - HOUSE.z];
/** Standing upstairs, in the room or on the porch. */
export const upstairs = (x: number, y: number, z: number) => {
  const [a, b] = toHouse(x, z);
  return y > HOUSE.y - 0.5 && Math.abs(a) < HOUSE.hx + 0.3 && b > -HOUSE.hz - 0.3 && b < PORCH_Z + 0.3;
};
export const indoors = (x: number, y: number, z: number) => upstairs(x, y, z) && toHouse(x, z)[1] < HOUSE.hz + 0.15;
