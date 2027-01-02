import type { GameModeId } from '@/games/core/types';
import { EDGE } from './edge';
import { HOUSE, PORCH_Z } from './house';
import type { Floor, Solid } from './walk';

/**
 * One open village. Every game has its own place in it, and a match is filmed at that place.
 * This file is plain numbers: the renderer, the walking rules and the tests all read it.
 */
export const PLACE_IDS = [
  'green',
  'house',
  'market',
  'pagoda',
  'bodhi',
  'school',
  'pavilion',
  'hayfield',
  'farm',
  'stage',
  'river',
  'coconuts',
  'garden',
  'paddies',
  'forest',
] as const;
export type PlaceId = (typeof PLACE_IDS)[number];
export interface Place {
  id: PlaceId;
  x: number;
  z: number;
  mode: GameModeId;
  /** ground: packed earth, grass or sand */ floor: 'earth' | 'grass' | 'sand' | 'stubble';
  /** size of the bare playing ground */ rx: number;
  rz: number;
}
const P = (id: PlaceId, x: number, z: number, mode: GameModeId, floor: Place['floor'] = 'earth', rx = 10, rz = 8.5): Place => ({
  id,
  x,
  z,
  mode,
  floor,
  rx,
  rz,
});
/** Scattered like a real village: no two places stand in a line. */
export const PLACES: Record<PlaceId, Place> = {
  green: P('green', 0, 0, 'chol-chhoung'),
  house: P('house', HOUSE.x, HOUSE.z + 11.6, 'bos-angkunh'),
  market: P('market', -34, 3, 'kham-pekuok'),
  pagoda: P('pagoda', 23, -47, 'veay-kaom', 'sand'),
  bodhi: P('bodhi', 54, -38, 'leak-kanseng', 'sand'),
  school: P('school', -8, -44, 'dandeum-sloek', 'grass', 11, 9),
  pavilion: P('pavilion', -38, -38, 'sdaech-chong'),
  hayfield: P('hayfield', 78, -18, 'teanh-proat', 'stubble', 12, 9),
  farm: P('farm', 60, 8, 'chab-kon-khlaeng', 'stubble', 12, 9),
  stage: P('stage', -64, -14, 'ram-kaoey'),
  river: P('river', 8, 46, 'boum-teuk', 'sand', 11, 8.5),
  coconuts: P('coconuts', 40, 57, 'kouh-traloak', 'sand'),
  garden: P('garden', -30, 50, 'pongrat', 'grass', 11, 9),
  paddies: P('paddies', 70, 44, 'lout-bav', 'earth', 12, 7),
  forest: P('forest', -62, 42, 'lort-antaek', 'earth', 8.5, 7.5),
};
export const PLACE_LIST = PLACE_IDS.map((i) => PLACES[i]);
const byMode = new Map(PLACE_LIST.map((p) => [p.mode, p]));
export const placeOf = (m: GameModeId): Place => byMode.get(m)!;

/** The river winds across the whole map, half * 2 wide. Bridges are the way over. */
export const RIVER = { mid: 24, sway: 5, len: 24, half: 3.5 } as const;
export const riverAt = (x: number) => RIVER.mid + RIVER.sway * Math.sin(x / RIVER.len);
/** the same line for the shaders, which paint the water and keep the grass out of it */
export const riverGlsl = (x: string) =>
  `(${RIVER.mid.toFixed(1)} + ${RIVER.sway.toFixed(1)} * sin(${x} / ${RIVER.len.toFixed(1)}))`;
export const BRIDGES = [-48, 0, 46] as const;
/** Footpaths, as lines of points. They join every place, and the way to a game follows them. */
export const PATHS: [number, number][][] = [
  // the main street
  [
    [-64, -11],
    [-52, -4],
    [-45, 8],
    [-34, 7],
    [-22, 9.5],
    [-13, 7.7],
    [-7, 4],
    [-4, 0.9],
    [0, 0.3],
    [4, 0.9],
    [8, 3.4],
    [13, 4.9],
    [23, 0],
    [34, -7],
    [44, -3],
    [44.5, 3],
    [51, 6],
    [60, 11],
  ],
  // up to the pavilion and the school
  [
    [-52, -4],
    [-50, -18],
    [-48, -28],
    [-38, -35],
    [-24, -32],
    [-8, -41],
  ],
  // the lane under the New Year sign
  [
    [-0.5, -5],
    [-0.5, -12],
    [-1, -22],
    [-2, -32],
    [-8, -41],
  ],
  [
    [-1, -22],
    [10, -25],
    [23, -27],
    [23, -45],
  ],
  [
    [23, -27],
    [38, -29],
    [48, -32],
    [54, -35],
    [62, -27],
    [63, -17],
    [78, -15],
  ],
  [
    [60, 11],
    [75, 9],
    [79, -3],
    [78, -15],
  ],
  // over the bridges
  [
    [-7, 4],
    [-4.9, 8],
    [-2.4, 10.8],
    [0, 12.4],
    [0, 17],
    [0, 31],
    [-8, 37],
    [-7, 46],
    [8, 49],
    [20, 54],
    [25, 60],
    [40, 60],
  ],
  [
    [-45, 8],
    [-48, 13],
    [-48, 26],
    [-46, 36],
    [-50, 45],
    [-62, 45],
  ],
  [
    [-46, 36],
    [-44, 49],
    [-30, 53],
    [-15, 53],
    [-7, 46],
  ],
  [
    [51, 6],
    [47, 15],
    [46, 23],
    [46, 35],
    [55, 40],
    [57, 49],
    [70, 47],
  ],
  [
    [57, 49],
    [52, 59],
    [40, 60],
  ],
];

export const KINDS = [
  'mango',
  'bodhi',
  'coco',
  'palm',
  'banana',
  'bush',
  'bloom',
  'flowers',
  'fence',
  'bench',
  'jar',
  'hay',
  'sheaf',
  'hut',
  'coop',
  'cart',
  'sala',
  'vihara',
  'stupa',
  'gate',
  'school',
  'flag',
  'stall',
  'mats',
  'stage',
  'boat',
  'bridge',
  'lotus',
  'reeds',
  'rock',
  'hedge',
  'altar',
  'home',
  'lantern',
  'well',
  'scarecrow',
  'buffalo',
  'rice',
  'fern',
] as const;
export type Kind = (typeof KINDS)[number];
export interface Thing {
  kind: Kind;
  x: number;
  z: number;
  yaw: number;
  s: number;
}
/** What each thing blocks, in its own space. */
const box = (hx: number, hz: number, x = 0, z = 0, more: Partial<Solid> = {}) => ({ hx, hz, x, z, yaw: 0, ...more }) as Solid;
const round = (r: number, x = 0, z = 0, more: Partial<Solid> = {}) => ({ r, x, z, ...more }) as Solid;
/** A low platform with steps at the front: you walk up the steps or jump on, and never end up inside it. */
const platform = (hx: number, hz: number, h: number, stepHalf: number, run: number): { solids: Solid[]; floors: Floor[] } => ({
  solids: [
    box(hx, hz, 0, 0, { y0: 0, y1: h - 0.4 }),
    // under the upper steps
    box(stepHalf, run / 4, 0, hz + run / 4, { y0: 0, y1: h * (0.5 - 0.28 / run) - 0.02 }),
  ],
  floors: [
    { x: 0, z: 0, hx, hz, yaw: 0, a: h, b: h },
    { x: 0, z: hz + run / 2, hx: stepHalf, hz: run / 2, yaw: 0, a: h, b: 0 },
  ],
});
const posts = (hx: number, hz: number, nx: number, r = 0.14) =>
  Array.from({ length: nx }, (_, i) => -hx + (i * 2 * hx) / (nx - 1)).flatMap((x) => [round(r, x, -hz), round(r, x, hz)]);
const SALA = platform(3.3, 2.3, 0.5, 1.1, 0.9),
  STAGE = platform(4.2, 2.1, 0.9, 1, 1.5),
  VIHARA = platform(6.2, 4.2, 0.8, 1.7, 1.5);
export const SHAPES: Record<Kind, { solids: Solid[]; floors?: Floor[] }> = {
  mango: { solids: [round(0.42, 0, 0, { tall: true })] },
  bodhi: { solids: [round(1.15, 0, 0, { tall: true })] },
  coco: { solids: [round(0.24)] },
  palm: { solids: [round(0.28)] },
  banana: { solids: [round(0.3)] },
  bush: { solids: [round(0.45)] },
  bloom: { solids: [round(0.45)] },
  flowers: { solids: [] },
  fence: { solids: [box(1.5, 0.08, 0, 0, { y1: 1.1 })] },
  bench: { solids: [box(1.35, 0.28, 0, 0, { y1: 0.46 })] },
  jar: { solids: [round(0.42)] },
  hay: { solids: [round(1.45, 0, 0, { tall: true })] },
  sheaf: { solids: [round(0.3)] },
  hut: { solids: posts(1.45, 1.05, 2), floors: [] },
  coop: { solids: [box(1.0, 0.7)] },
  cart: { solids: [box(0.85, 1.5)] },
  sala: { solids: [...SALA.solids, ...posts(3.05, 2.05, 3)], floors: SALA.floors },
  vihara: {
    solids: [...VIHARA.solids, box(4.7, 2.9, 0, -0.5, { tall: true }), ...posts(5.6, 3.6, 5, 0.17)],
    floors: VIHARA.floors,
  },
  stupa: { solids: [round(1.35, 0, 0, { tall: true })] },
  gate: { solids: [box(0.42, 0.42, -2.1, 0), box(0.42, 0.42, 2.1, 0)] },
  school: { solids: [box(5.6, 2.2, 0, 0, { tall: true })] },
  flag: { solids: [round(0.45)] },
  stall: { solids: [box(1.55, 0.85, 0, 0, { tall: true })] },
  mats: { solids: [] },
  stage: { solids: [...STAGE.solids, box(4.1, 0.12, 0, -2.0, { tall: true })], floors: STAGE.floors },
  boat: { solids: [] },
  bridge: {
    solids: [box(0.07, 4.6, -1.42, 0), box(0.07, 4.6, 1.42, 0)],
    floors: [
      { x: 0, z: 0, hx: 1.45, hz: 2.2, yaw: 0, a: 0.75, b: 0.75 },
      { x: 0, z: -3.5, hx: 1.45, hz: 1.3, yaw: 0, a: 0, b: 0.75 },
      { x: 0, z: 3.5, hx: 1.45, hz: 1.3, yaw: 0, a: 0.75, b: 0 },
    ],
  },
  lotus: { solids: [] },
  reeds: { solids: [] },
  rock: { solids: [round(0.5)] },
  hedge: { solids: [] },
  altar: { solids: [box(0.95, 0.5)] },
  home: {
    solids: [box(2.75, 1.85, 0, 0, { tall: true }), box(0.9, 2.9, 3.5, 1.0, { tall: true })],
  },
  lantern: { solids: [round(0.1)] },
  well: { solids: [round(0.75)] },
  scarecrow: { solids: [round(0.16)] },
  buffalo: { solids: [box(0.5, 1.15)] },
  rice: { solids: [] },
  fern: { solids: [] },
};

const t = (kind: Kind, x: number, z: number, yaw = 0, s = 1): Thing => ({ kind, x, z, yaw, s });
/** Around every game: benches for the audience, and nothing tall between the camera and the players. */
const crowd = [t('bench', 2.9, -7.7, 0.05), t('bench', -4.2, -8.2, 0.1)];
const line = (kind: Kind, x0: number, z0: number, x1: number, z1: number, step: number, s = 1): Thing[] => {
  const L = Math.hypot(x1 - x0, z1 - z0),
    n = Math.max(1, Math.round(L / step)),
    yaw = -Math.atan2(z1 - z0, x1 - x0);
  return Array.from({ length: n }, (_, i) => t(kind, x0 + ((i + 0.5) * (x1 - x0)) / n, z0 + ((i + 0.5) * (z1 - z0)) / n, yaw, s));
};
/** Scenery by place, measured from the middle of its playing ground. The camera looks north, so the sights stand north. */
const SCENERY: Record<PlaceId, Thing[]> = {
  // the yard itself is its own model
  green: [t('altar', 5.3, -5.2, -0.5)],
  house: [
    // the house itself is its own model
    t('altar', -6.4, -5.9, 0.35),
    t('lantern', -8.0, -5.0),
    t('mango', -9.6, -9.6, 0.4, 1.1),
    t('mango', 9.5, -9, 2, 1),
    t('banana', -7.9, -13.4, 1),
    t('banana', 7.4, -15, 2.4, 1.1),
    t('jar', -5.9, -8.6),
    t('jar', 6.0, -8.4, 0, 0.8),
    t('coco', 11.6, -14.5, 1),
    t('well', 10.6, -2.6),
    t('bloom', 6.3, -6.9),
    t('bloom', -4.6, -6.6, 1, 0.7),
    t('bush', 11, -6.2),
    t('bench', -9.6, -2.2, 1.35),
  ],
  market: [
    ...crowd,
    t('stall', -8.6, -5.4, 0.75),
    t('stall', -4.4, -11.2, 0.15),
    t('stall', 0.4, -11.6, 0),
    t('stall', 5.2, -11, -0.2),
    t('stall', 9.2, -5.2, -0.8),
    t('mats', -8.9, -1.6, 0.3),
    t('mats', 9.2, -1.2, -0.3),
    t('jar', -6.4, -9.4, 0, 0.9),
    t('jar', 7.3, -8.9, 0, 0.8),
    t('mango', -11.8, -10.5, 1, 1.15),
    t('mango', 11.5, -11, 3, 1.1),
    t('home', -1.6, -18, 0.05),
    t('lantern', -6.8, -7.4),
    t('lantern', 7.2, -7.0),
    t('cart', 11.4, 2.2, 0.4),
    t('coco', -13.2, -4.5, 2),
  ],
  pagoda: [
    ...crowd,
    t('vihara', 0, -14.5),
    t('stupa', -9.6, -11.2, 0, 1.05),
    t('stupa', 9.6, -11.2, 0.4, 1.05),
    t('gate', 0, 17.4),
    t('palm', -12.6, -7, 1),
    t('palm', 12.8, -8, 4),
    t('palm', -13.6, -15, 2, 1.1),
    t('palm', 13.9, -15.5, 5, 1.05),
    t('bloom', -6.2, -9.4, 0, 0.8),
    t('bloom', 6.2, -9.4, 1, 0.8),
    t('lantern', -7.6, -6.6),
    t('lantern', 7.6, -6.6),
    t('flag', -10.8, -3.6),
  ],
  bodhi: [
    ...crowd,
    t('bodhi', 0.6, -12.8, 0, 1),
    t('altar', -3.4, -9.9, 0.2, 0.9),
    t('sala', 10.6, -9.2, -0.75),
    t('stupa', -10.6, -9.8, 0, 0.8),
    t('rock', 4.4, -10.4, 1),
    t('fern', 3.6, -10.9),
    t('fern', -2.1, -11.3, 2),
    t('fern', 5.6, -11.2, 1),
    t('bush', -7.6, -8.2, 0, 0.8),
    t('mango', -13, -4, 2),
    t('palm', 13.6, -15, 3),
    t('lantern', 6.9, -7.2),
    t('bush', 12.6, -2.8),
  ],
  school: [
    ...crowd,
    t('school', 0, -14),
    t('flag', -8.2, -8.2),
    t('mango', 9.4, -10, 1, 1.1),
    t('mango', -12.2, -9.6, 4, 1.05),
    t('bloom', -3.6, -10.8, 0, 0.7),
    t('bloom', 3.8, -10.8, 1, 0.7),
    t('bush', 6.6, -11, 0, 0.8),
    ...line('fence', -14, -18, 14, -18, 3),
    ...line('fence', -13.6, -17, -13.6, -2, 3),
    t('coco', 12.8, -4.5, 2),
  ],
  pavilion: [
    ...crowd,
    t('sala', 0, -12.4, 0, 1.25),
    t('gate', -9.8, -8.2, 0.5, 0.8),
    t('lantern', -4.6, -9.4),
    t('lantern', 4.6, -9.4),
    t('bloom', -6.6, -10.2),
    t('bloom', 6.6, -10.2, 1),
    t('flowers', -8.4, -5.6),
    t('flowers', 8.4, -5.6, 1),
    t('coco', -11.6, -12.6, 1),
    t('coco', 11.8, -12.8, 3),
    t('palm', 8.4, -17, 2),
    t('palm', -7.6, -17.4, 5),
    t('mango', 12.6, -5.5, 2),
  ],
  hayfield: [
    ...crowd,
    t('hay', -8.2, -11.6),
    t('hay', 7.6, -12.4, 1, 1.15),
    t('hay', 11.8, -7.4, 2, 0.85),
    ...line('sheaf', -12, -14.5, 12, -15, 2.2),
    ...line('sheaf', -11, -17, 11, -17.6, 2.4),
    t('cart', -10.6, -6, 0.9),
    t('buffalo', -8.1, -7.4, 1.2),
    t('palm', -1.6, -13.4, 1, 1.05),
    t('palm', 3.2, -16.5, 4),
    t('palm', -12.8, -12, 6, 1.1),
    t('hut', 1.4, -11.4, 0.1),
  ],
  farm: [
    ...crowd,
    t('hut', -7.6, -10.4, 0.3),
    t('coop', 7.2, -9.4, -0.3),
    t('coop', 9.8, -7.4, -0.7, 0.85),
    t('hay', 1.6, -12.6, 2),
    t('hay', -12.1, -6, 1, 0.9),
    t('scarecrow', 5.0, -14),
    ...line('rice', -11, -15.5, 12, -15.5, 1.9),
    ...line('rice', -11, -17.2, 12, -17.2, 1.9),
    t('banana', 12.2, -12, 1),
    t('buffalo', 12.0, -2.6, -0.6),
    ...line('fence', -13.4, -13.6, 13.4, -13.9, 3).filter((_, i) => i !== 5),
    t('palm', -4.0, -19, 3),
    t('jar', -4.8, -9.8),
  ],
  stage: [
    ...crowd.map((c) => ({ ...c, z: c.z + 0.6 })),
    t('stage', 0, -12),
    t('lantern', -6.4, -7.8),
    t('lantern', 6.4, -7.8),
    t('stall', 9.6, -6.4, -0.85),
    t('stall', -9.8, -6.2, 0.85),
    t('coco', -9.2, -14, 2),
    t('coco', 9.6, -14.4, 1),
    t('mango', -13, 1.5, 1),
    t('mats', -9.8, -1.4, 0.2),
    t('home', -12.8, -18, 0.3),
  ],
  river: [
    t('boat', -6, -19.4, 1.45),
    t('boat', 7.2, -21, 1.7),
    t('bench', 4.6, -8.2, 0.05),
    t('bench', -4.6, -8.3, -0.05),
    t('hut', -9.4, -9.4, 0.35),
    t('jar', -7.1, -8.0),
    t('jar', -6.4, -8.8, 0, 0.75),
    t('coco', 9.6, -9.6, 0),
    t('coco', 12.4, -7.6, 4),
    t('coco', -13, -8, 2),
    ...[-12, -9.5, -5, 4, 8.5, 12].map((x, i) => t('reeds', x, -15.9 + (i % 2) * 0.5, i)),
    ...[-10.5, -3.6, 5.2, 10.4].map((x, i) => t('lotus', x, -18.2 - (i % 2) * 1.2, i)),
    t('rock', 7.1, -12.8, 1),
    t('rock', -3.9, -13.2, 2, 0.7),
    t('bush', 13, -2.6),
  ],
  coconuts: [
    ...crowd,
    ...(
      [
        [-9.6, -6.6],
        [-7.2, -11],
        [-2.4, -12.4],
        [1.8, -10.9],
        [5.4, -12.8],
        [8.8, -9.6],
        [11.6, -5.6],
        [-12.4, -10.6],
        [12.8, -12],
        [-12.6, -1.6],
      ] as const
    ).map(([x, z], i) => t('coco', x, z, i * 1.7, 0.9 + (i % 3) * 0.12)),
    t('hut', -5.0, -14.2, 0.1),
    t('boat', 8.6, -19, 1.5),
    t('reeds', 3.4, -15.8),
    t('reeds', -10, -15.8, 2),
    t('lotus', -3, -18.5, 1),
    t('mats', 8.8, -2.2, -0.4),
  ],
  garden: [
    ...crowd,
    ...Array.from({ length: 9 }, (_, i) => t('bloom', -11 + i * 2.75, -11 - (i % 2) * 1.1, i, 0.85 + (i % 3) * 0.1)),
    ...Array.from({ length: 8 }, (_, i) => t('flowers', -10 + i * 2.8, -9.4 + (i % 2) * 0.5, i)),
    t('sala', -9.6, -6.2, 0.9, 0.8),
    t('mango', 10.8, -8.2, 2, 1.1),
    t('mango', -12.9, -11.6, 5),
    t('lotus', -1.5, -18.5),
    t('lotus', 6.5, -19.4, 2),
    t('lantern', 6.6, -7.8),
    t('lantern', -5.9, -8.9),
  ],
  paddies: [
    t('bench', 2.9, -8.3, 0.05),
    t('bench', -4.2, -8.5, 0.1),
    ...[-10.2, -12, -13.8].flatMap((z) => line('rice', -13, z, 13, z, 1.9)),
    t('scarecrow', -5.4, -11.1, 0.4),
    t('palm', -8.6, -15.2, 2, 1.05),
    t('palm', 9.4, -15.3, 1),
    t('buffalo', 10.6, -8.2, 1.9),
    t('hut', -10.9, -7.0, 0.5),
    t('hay', 12.6, -3.8, 1, 0.8),
  ],
  forest: [
    ...(
      [
        [-9, -5.6],
        [-6.6, -10.4],
        [-1.2, -11.8],
        [4.6, -11],
        [9.2, -7],
        [-11.6, -0.6],
        [11.4, -0.8],
        [-11.8, -11.4],
        [11, -12.6],
      ] as const
    ).map(([x, z], i) => t('mango', x, z, i * 2.1, 1.05 + (i % 3) * 0.14)),
    t('banana', -4.1, -9.2, 1),
    t('banana', 7.0, -9.4, 3, 0.9),
    ...(
      [
        [-7.2, -6.8],
        [-3, -10],
        [2, -9.8],
        [6.2, -7.6],
        [9.4, -4.2],
        [-9.6, -2.8],
      ] as const
    ).map(([x, z], i) => t('fern', x, z, i)),
    t('rock', 3.2, -8.8, 1, 1.1),
    t('rock', -5.2, -7.9, 2, 0.9),
    t('bench', -1.0, -8.6, 0.05),
    t('bush', 0.9, -10.9),
  ],
};
/** The New Year sign over the lane north of the green. */
export const ARCH = { x: -0.4, z: -9.7, half: 3.1 };
/** What grows in the water or on its edge keeps its distance to the river, wherever that bends. */
const wet = (q: Thing): Thing => ({ ...q, z: q.z + riverAt(q.x) - RIVER.mid });
const toPath = (x: number, z: number) => {
  let best = 1e9;
  for (const p of PATHS)
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1],
        bx = p[i][0] - ax,
        bz = p[i][1] - az,
        u = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz)));
      best = Math.min(best, Math.hypot(x - ax - bx * u, z - az - bz * u));
    }
  return best;
};
/** how far a point is from the nearest footpath */
export { toPath as pathDistance };
/** Things between the places, in world space: a few houses by hand, */
const SET: Thing[] = [
  ...BRIDGES.map((x) => t('bridge', x, riverAt(x))),
  t('home', -65, 9, 0.25),
  t('home', -75.5, 4, 0.6, 0.95),
  t('home', -13.5, -20, 0.3, 0.95),
  t('home', -22, -22.5, -0.2),
  t('home', 14, -16.5, -0.35, 0.95),
  t('home', 55, -11.5, -0.1),
  t('home', -8, 61, 0.15),
  t('home', 66, 60, -0.3),
  t('hay', -70.5, 12, 1, 0.9),
  t('well', -59, 8.5),
  t('buffalo', -57.5, 15, 0.8),
  t('hay', 76, 13.5, 2, 0.9),
  t('buffalo', 69, 18, -0.7),
  t('scarecrow', 80, 60, 0.3),
  ...[-76, -66, -57, -38, -27, -16, -7, 9, 21, 32, 56, 68, 80, 89].flatMap((x, i) => [
    wet(t('reeds', x, RIVER.mid - RIVER.half + 0.25, i)),
    wet(t('reeds', x + 3.5, RIVER.mid + RIVER.half - 0.3, i + 2)),
    ...(i % 2 ? [wet(t('lotus', x + 2, 22.8 + (i % 3) * 0.8, i))] : []),
  ]),
  wet(t('boat', -22, 23.6, 1.45)),
  wet(t('boat', 62, 24.2, 1.65)),
];
/** and trees and bushes sown wherever nothing else stands, always in the same spots. */
function sow(n: number): Thing[] {
  let seed = 7;
  const r = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    },
    kinds: [Kind, number][] = [
      ['mango', 3.6],
      ['coco', 2.4],
      ['bush', 1.6],
      ['palm', 2.4],
      ['mango', 3.6],
      ['banana', 1.8],
      ['bloom', 1.4],
      ['rock', 1.4],
    ],
    out: Thing[] = [];
  for (let i = 0; i < 6000 && out.length < n; i++) {
    const x = EDGE.x0 + r() * (EDGE.x1 - EDGE.x0),
      z = EDGE.z0 + r() * (EDGE.z1 - EDGE.z0),
      [k, room] = kinds[out.length % kinds.length];
    if (Math.abs(z - riverAt(x)) < RIVER.half + 1.6 || toPath(x, z) < room) continue;
    // not in a playing ground, its scenery, or the picture taken from the south of it
    if (PLACE_LIST.some((p) => Math.abs(x - p.x) < 15 && z > p.z - 19.5 && z < p.z + 17)) continue;
    if (SET.some((q) => q.kind !== 'reeds' && q.kind !== 'lotus' && Math.hypot(q.x - x, q.z - z) < 4 + room)) continue;
    if (out.some((q) => Math.hypot(q.x - x, q.z - z) < 1.5 + room)) continue;
    out.push(t(k, x, z, r() * 6.28, 0.9 + r() * 0.3));
  }
  return out;
}
const BETWEEN: Thing[] = [...SET, ...sow(64)];
/** Trees on the horizon. They close the view all the way round. */
const HORIZON: Thing[] = Array.from({ length: 96 }, (_, i) => {
  const a = (i / 96) * Math.PI * 2,
    k = 1 + ((i * 37) % 11) / 45;
  return t('hedge', 5 + Math.sin(a) * 120 * k, 2 + Math.cos(a) * 108 * k, i, 0.75 + ((i * 53) % 9) / 16);
});

const square = (q: Thing) => `${Math.round(q.x / 40)},${Math.round(q.z / 40)}`;
const spin = (x: number, z: number, yaw: number, s: number): [number, number] => {
  const c = Math.cos(yaw),
    n = Math.sin(yaw);
  return [(x * c + z * n) * s, (-x * n + z * c) * s];
};
/** Everything, in world space, grouped so that whatever is far away or behind you is skipped. */
export const GROUPS: { id: PlaceId | 'between' | 'horizon'; x: number; z: number; things: Thing[] }[] = [
  ...PLACE_LIST.map((p) => ({
    id: p.id,
    x: p.x,
    z: p.z,
    things: SCENERY[p.id].map((q) =>
      // written for a place 20 m south of the water
      q.kind === 'reeds' || q.kind === 'lotus' || q.kind === 'boat'
        ? wet({ ...q, x: q.x + p.x, z: q.z + RIVER.mid + 20 })
        : { ...q, x: q.x + p.x, z: q.z + p.z },
    ),
  })),
  // in squares, so the far side of the map can be skipped
  ...[...new Set(BETWEEN.map(square))].map((k) => {
    const [x, z] = k.split(',').map((n) => Number(n) * 40);
    return { id: 'between' as const, x, z, things: BETWEEN.filter((q) => square(q) === k) };
  }),
  { id: 'horizon', x: 0, z: 0, things: HORIZON },
];
export function solidsOf(q: Thing): Solid[] {
  return SHAPES[q.kind].solids.map((s) => {
    const [x, z] = spin(s.x, s.z, q.yaw, q.s),
      h = { ...(s.y0 !== undefined && { y0: s.y0 * q.s }), ...(s.y1 !== undefined && { y1: s.y1 * q.s }) };
    return 'r' in s
      ? { ...s, ...h, x: q.x + x, z: q.z + z, r: s.r * q.s }
      : { ...s, ...h, x: q.x + x, z: q.z + z, hx: s.hx * q.s, hz: s.hz * q.s, yaw: s.yaw + q.yaw };
  });
}
export function floorsOf(q: Thing): Floor[] {
  return (SHAPES[q.kind].floors ?? []).map((f) => {
    const [x, z] = spin(f.x, f.z, q.yaw, q.s);
    return { x: q.x + x, z: q.z + z, hx: f.hx * q.s, hz: f.hz * q.s, yaw: f.yaw + q.yaw, a: f.a * q.s, b: f.b * q.s };
  });
}
const H = HOUSE,
  wall = (x0: number, x1: number, z0: number, z1: number, y0: number = H.y, y1 = 99): Solid => ({
    x: H.x + (x0 + x1) / 2,
    z: H.z + (z0 + z1) / 2,
    hx: Math.abs(x1 - x0) / 2 + 0.06,
    hz: Math.abs(z1 - z0) / 2 + 0.06,
    yaw: 0,
    y0,
    y1,
  });
/** The house: posts you can walk between, a floor upstairs, walls with a doorway, and the steps. */
export const HOUSE_FLOORS: Floor[] = [
  { x: H.x, z: H.z + H.porch / 2, hx: H.hx, hz: H.hz + H.porch / 2, yaw: 0, a: H.y, b: H.y },
  { x: H.x + H.stairX, z: H.z + PORCH_Z + H.run / 2, hx: H.stairHalf, hz: H.run / 2, yaw: 0, a: H.y, b: 0 },
];
export const HOUSE_SOLIDS: Solid[] = [
  ...[-4.4, -1.5, 1.5, 4.4].flatMap((x) =>
    [-2.5, 0.2, 2.6, PORCH_Z - 0.1].map((z): Solid => ({ x: H.x + x, z: H.z + z, r: 0.16, y0: 0, y1: H.y - 0.3 })),
  ),
  wall(-H.hx, H.hx, -H.hz, -H.hz),
  wall(-H.hx, -H.hx, -H.hz, PORCH_Z),
  wall(H.hx, H.hx, -H.hz, PORCH_Z),
  wall(-H.hx, H.doorX - H.doorHalf, H.hz, H.hz),
  wall(H.doorX + H.doorHalf, H.hx, H.hz, H.hz),
  wall(-H.hx, H.stairX - H.stairHalf - 0.05, PORCH_Z, PORCH_Z),
  wall(H.stairX + H.stairHalf + 0.05, H.hx, PORCH_Z, PORCH_Z),
  // the sides of the steps, and the low part underneath them
  wall(H.stairX - H.stairHalf - 0.08, H.stairX - H.stairHalf - 0.08, PORCH_Z, PORCH_Z + H.run, 0),
  wall(H.stairX + H.stairHalf + 0.08, H.stairX + H.stairHalf + 0.08, PORCH_Z, PORCH_Z + H.run, 0),
  wall(H.stairX - H.stairHalf, H.stairX + H.stairHalf, PORCH_Z + 0.1, PORCH_Z + 0.2, 0, H.y - 0.6),
  // seen from outside, the whole upper floor stops the camera
  {
    x: H.x,
    z: H.z + H.porch / 2,
    hx: H.hx,
    hz: H.hz + H.porch / 2,
    yaw: 0,
    y0: H.y - 0.12,
    y1: H.y - 0.02,
    tall: true,
    lens: true,
  },
];
/** The water, in short pieces that follow the bends, with a gap at every bridge. */
const RIVER_SOLIDS: Solid[] = [EDGE.x0 - 4, ...BRIDGES.flatMap((b) => [b - 1.42, b + 1.42]), EDGE.x1 + 4]
  .reduce<[number, number][]>((a, v, i, all) => (i % 2 ? [...a, [all[i - 1], v]] : a), [])
  .flatMap(([a, b]) => {
    const n = Math.ceil((b - a) / 3);
    return Array.from({ length: n }, (_, i) => {
      const x0 = a + ((b - a) * i) / n,
        x1 = a + ((b - a) * (i + 1)) / n;
      return {
        x: (x0 + x1) / 2,
        z: (riverAt(x0) + riverAt(x1)) / 2,
        hx: (x1 - x0) / 2,
        hz: RIVER.half - 0.45,
        yaw: 0,
      };
    });
  });
export const MAP_SOLIDS: Solid[] = [
  ...GROUPS.filter((g) => g.id !== 'horizon').flatMap((g) => g.things.flatMap(solidsOf)),
  ...HOUSE_SOLIDS,
  ...RIVER_SOLIDS,
  // the ribbons of the festival gate, which the camera should not look through
  { x: 0, z: 14.6, hx: 1.9, hz: 0.12, yaw: 0, y0: 1.5, y1: 3.6, tall: true, lens: true },
  ...[-1, 1].map((s): Solid => ({ x: ARCH.x + s * ARCH.half, z: ARCH.z, r: 0.12 })),
];
export const MAP_FLOORS: Floor[] = [...GROUPS.flatMap((g) => g.things.flatMap(floorsOf)), ...HOUSE_FLOORS];
