import { create } from 'zustand';
import type { CopyKey } from '@/i18n/en';
import type { Locale } from '@/i18n';
import { freshPurse, type Purse, readPurse } from '@/shop/goods';
import { AVATARS, type AvatarId, type Difficulty, type GameModeId, MODE_IDS, type VariantId } from '@/games/core/types';

export const BADGES = [
  'firstCatch',
  'clearRow',
  'fullPull',
  'unseen',
  'guardian',
  'mindReader',
  'onBeat',
  'lightFeet',
  'goodHost',
  'allEight',
] as const;
export type BadgeId = (typeof BADGES)[number];
export const badgeKey = (b: BadgeId, how = false) => `badge.${b}${how ? '.how' : ''}` as CopyKey;
export interface Saved {
  version: 2;
  locale: Locale;
  theme: 'day' | 'night';
  sound: boolean;
  motion: 'auto' | 'full' | 'less';
  quality: 'auto' | 'high' | 'medium' | 'low';
  pads: 'auto' | 'always';
  offsetMs: number;
  badges: BadgeId[];
  best: Record<string, number>;
  done: GameModeId[];
  seats: { name: string; avatar: AvatarId }[];
  difficulty: Difficulty;
  assist: boolean;
  practiced: GameModeId[];
  /** games whose tutorial has been seen, as game:version */ taught: string[];
  /** has picked a friend to walk around as */ met: boolean;
  /** first-time hints already followed */ walked: boolean;
  levels: { effects: number; ambience: number; voice: number };
  /** coins, and what they bought */ purse: Purse;
}
/** Where preferences live. Swap this for an account-backed store without touching the interface. */
export interface PrefStorage {
  read(): string | null;
  write(v: string): boolean;
  clear(): void;
}
const KEY = 'khmer-play';
export const browserStorage: PrefStorage = {
  read() {
    try {
      return window.localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  write(v) {
    try {
      window.localStorage.setItem(KEY, v);
      return true;
    } catch {
      return false;
    }
  },
  clear() {
    try {
      window.localStorage.removeItem(KEY);
    } catch {
      /* storage is off */
    }
  },
};
export const defaults = (): Saved => ({
  version: 2,
  locale: 'en',
  theme: 'day',
  sound: true,
  motion: 'auto',
  quality: 'auto',
  pads: 'auto',
  offsetMs: 0,
  badges: [],
  best: {},
  done: [],
  seats: [
    { name: '', avatar: 'dara' },
    { name: '', avatar: 'sreypov' },
  ],
  difficulty: 'normal',
  assist: false,
  practiced: [],
  taught: [],
  met: false,
  walked: false,
  levels: { effects: 1, ambience: 0.6, voice: 1 },
  purse: freshPurse(),
});
const unit = (v: unknown, d: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : d);
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const subset = <T extends string>(v: unknown, list: readonly T[]): T[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is T => list.includes(x as T)))] : [];
/** Every field is checked on the way in. Anything unreadable falls back to its default instead of breaking the page. */
export function parseSaved(raw: string | null): Saved {
  const d = defaults();
  if (!raw) return d;
  let o: Record<string, unknown>;
  try {
    const x: unknown = JSON.parse(raw);
    if (!x || typeof x !== 'object' || Array.isArray(x)) return d;
    o = x as Record<string, unknown>;
  } catch {
    return d;
  }
  const best: Record<string, number> = {};
  if (o.best && typeof o.best === 'object')
    for (const [k, v] of Object.entries(o.best as object))
      if (typeof v === 'number' && Number.isFinite(v) && /^[a-z]+(-[a-z]+)*:/.test(k)) best[k] = v;
  const seats = Array.isArray(o.seats)
    ? o.seats.slice(0, 6).map((s: { name?: unknown; avatar?: unknown }, i) => ({
        name: typeof s?.name === 'string' ? s.name.slice(0, 16) : '',
        avatar: oneOf(s?.avatar, AVATARS, AVATARS[i]),
      }))
    : d.seats;
  const lv = (o.levels && typeof o.levels === 'object' ? o.levels : {}) as Record<string, unknown>;
  const badges = subset(o.badges, BADGES),
    done = subset(o.done, MODE_IDS);
  return {
    version: 2,
    locale: oneOf(o.locale, ['en', 'km'] as const, d.locale),
    theme: oneOf(o.theme, ['day', 'night'] as const, d.theme),
    sound: typeof o.sound === 'boolean' ? o.sound : d.sound,
    motion: oneOf(o.motion, ['auto', 'full', 'less'] as const, 'auto'),
    quality: oneOf(o.quality, ['auto', 'high', 'medium', 'low'] as const, 'auto'),
    pads: oneOf(o.pads, ['auto', 'always'] as const, 'auto'),
    offsetMs: typeof o.offsetMs === 'number' && Math.abs(o.offsetMs) <= 300 ? Math.round(o.offsetMs) : 0,
    badges,
    best,
    done,
    seats: seats.length >= 2 ? seats : d.seats,
    difficulty: oneOf(o.difficulty, ['easy', 'normal', 'hard'] as const, 'normal'),
    assist: o.assist === true,
    practiced: subset(o.practiced, MODE_IDS),
    taught: Array.isArray(o.taught) ? o.taught.filter((x): x is string => typeof x === 'string').slice(0, 80) : [],
    met: o.met === true,
    walked: o.walked === true,
    levels: { effects: unit(lv.effects, 1), ambience: unit(lv.ambience, 0.6), voice: unit(lv.voice, 1) },
    purse: readPurse(o.purse, done, badges),
  };
}
export const bestKey = (m: GameModeId, v: VariantId, d: Difficulty, assist: boolean) =>
  `${m}:${v}:${d}:${assist ? 'assist' : 'std'}`;
interface PrefsState extends Saved {
  ready: boolean;
  persistent: boolean;
  load(): void;
  set(p: Partial<Saved>): void;
  wipe(): void;
}
let storage: PrefStorage = browserStorage;
export const swapStorage = (s: PrefStorage) => {
  storage = s;
};
const pick = (s: PrefsState): Saved => ({
  version: 2,
  locale: s.locale,
  theme: s.theme,
  sound: s.sound,
  motion: s.motion,
  quality: s.quality,
  pads: s.pads,
  offsetMs: s.offsetMs,
  badges: s.badges,
  best: s.best,
  done: s.done,
  seats: s.seats,
  difficulty: s.difficulty,
  assist: s.assist,
  practiced: s.practiced,
  taught: s.taught,
  met: s.met,
  walked: s.walked,
  levels: s.levels,
  purse: s.purse,
});
export const usePrefs = create<PrefsState>()((set, get) => ({
  ...defaults(),
  ready: false,
  persistent: true,
  load() {
    const saved = parseSaved(storage.read());
    set({ ...saved, ready: true, persistent: storage.write(JSON.stringify(saved)) });
  },
  set(p) {
    set(p);
    set({ persistent: storage.write(JSON.stringify(pick(get()))) });
  },
  /** coins and everything bought stay: they are not records */
  wipe() {
    get().set({ badges: [], best: {}, done: [], practiced: [], taught: [] });
  },
}));
export const reducedMotion = () => {
  const m = usePrefs.getState().motion;
  return (
    m === 'less' ||
    (m === 'auto' && typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
};
