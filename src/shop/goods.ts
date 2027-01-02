/** Everything the shop sells. Coins come only from playing; nothing here costs real money. */
export const SLOTS = ['hat', 'neck', 'back', 'trail'] as const;
export type Slot = (typeof SLOTS)[number];
export const SHELVES = [...SLOTS, 'home'] as const;
export type Shelf = (typeof SHELVES)[number];
export const GOODS = {
  'hat-krama': { shelf: 'hat', price: 40 },
  'hat-palm': { shelf: 'hat', price: 60 },
  'hat-jasmine': { shelf: 'hat', price: 90 },
  'hat-star': { shelf: 'hat', price: 110 },
  'hat-lotus': { shelf: 'hat', price: 150 },
  'hat-gold': { shelf: 'hat', price: 400 },
  'neck-red': { shelf: 'neck', price: 40 },
  'neck-blue': { shelf: 'neck', price: 40 },
  'neck-green': { shelf: 'neck', price: 40 },
  'neck-jasmine': { shelf: 'neck', price: 90 },
  'back-fan': { shelf: 'back', price: 70 },
  'back-basket': { shelf: 'back', price: 80 },
  'back-drum': { shelf: 'back', price: 140 },
  'back-star': { shelf: 'back', price: 180 },
  'back-kite': { shelf: 'back', price: 220 },
  'trail-petals': { shelf: 'trail', price: 200 },
  'trail-fireflies': { shelf: 'trail', price: 250 },
  'trail-stars': { shelf: 'trail', price: 300 },
  'home-lantern': { shelf: 'home', price: 100 },
  'home-fish': { shelf: 'home', price: 130 },
  'home-drum': { shelf: 'home', price: 160 },
  'home-tv': { shelf: 'home', price: 240 },
} as const satisfies Record<string, { shelf: Shelf; price: number }>;
export type GoodId = keyof typeof GOODS;
export const GOOD_IDS = Object.keys(GOODS) as GoodId[];
export const isGood = (v: unknown): v is GoodId => typeof v === 'string' && Object.hasOwn(GOODS, v);
export const onShelf = (s: Shelf) => GOOD_IDS.filter((g) => GOODS[g].shelf === s);

/** What someone has on: at most one thing for each part of the body, always in the same order. */
export type Wear = GoodId[];
/** From this device or another phone: unknown things and second hats are dropped. */
export function readWear(v: unknown): Wear {
  if (!Array.isArray(v)) return [];
  const got = v.slice(0, 12).filter(isGood);
  return SLOTS.flatMap((s) => got.find((g) => GOODS[g].shelf === s) ?? []);
}
export const putOn = (w: Wear, g: GoodId) => readWear([g, ...w]);
export const takeOff = (w: Wear, g: GoodId) => w.filter((x) => x !== g);
export const sameWear = (a: Wear = [], b: Wear = []) => a.length === b.length && a.every((x, i) => x === b[i]);

/* ---- coins ---- */
export const WELCOME = 50;
export const MAX_COINS = 999_999;
export const PAY = {
  /** for finishing any match */ play: 10,
  win: 10,
  /** each game, once */ first: 30,
  best: 5,
  /** with at least one other person */ friend: 5,
  /** each badge, once */ badge: 20,
} as const;
export type Why = keyof typeof PAY;
export interface Gain {
  why: Why;
  n: number;
}
export interface Purse {
  coins: number;
  owned: GoodId[];
  wear: Wear;
  /** what has been paid for already and is never paid again: "first:<game>" and "badge:<badge>" */ paid: string[];
}
/** Nothing saved yet: a little to start with, and everything someone did before there was a shop. */
export function freshPurse(done: string[] = [], badges: string[] = []): Purse {
  return {
    coins: WELCOME + done.length * PAY.first + badges.length * PAY.badge,
    owned: [],
    wear: [],
    paid: [...done.map((d) => `first:${d}`), ...badges.map((b) => `badge:${b}`)],
  };
}
export function readPurse(raw: unknown, done: string[] = [], badges: string[] = []): Purse {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return freshPurse(done, badges);
  const o = raw as Record<string, unknown>,
    owned = Array.isArray(o.owned) ? GOOD_IDS.filter((g) => (o.owned as unknown[]).includes(g)) : [];
  return {
    coins:
      typeof o.coins === 'number' && Number.isFinite(o.coins) ? Math.min(MAX_COINS, Math.max(0, Math.floor(o.coins))) : WELCOME,
    owned,
    wear: readWear(o.wear).filter((g) => owned.includes(g)),
    paid: Array.isArray(o.paid)
      ? [...new Set(o.paid.filter((x): x is string => typeof x === 'string' && x.length < 40))].slice(0, 80)
      : [],
  };
}
/** Add what was earned. Things that are paid once carry a key. */
export function earnCoins(p: Purse, why: Why, key?: string): { purse: Purse; gain: Gain | null } {
  const k = key && `${why}:${key}`;
  if (k && p.paid.includes(k)) return { purse: p, gain: null };
  return {
    purse: { ...p, coins: Math.min(MAX_COINS, p.coins + PAY[why]), paid: k ? [...p.paid, k] : p.paid },
    gain: { why, n: PAY[why] },
  };
}
/** Buy it and put it on. The same purse comes back when it is already yours or too dear. */
export function buy(p: Purse, g: GoodId): Purse {
  const { price, shelf } = GOODS[g];
  if (p.owned.includes(g) || p.coins < price) return p;
  return { ...p, coins: p.coins - price, owned: [...p.owned, g], wear: shelf === 'home' ? p.wear : putOn(p.wear, g) };
}
