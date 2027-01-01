import { type CopyKey, en } from './en';
import { km } from './km';
import type { GameModeId, VariantId } from '@/games/core/types';

export type Locale = 'en' | 'km';
export type { CopyKey };
const DICT: Record<Locale, Record<CopyKey, string>> = { en, km };
export function translate(l: Locale, k: CopyKey, p?: Record<string, string | number>): string {
  const s = DICT[l][k] ?? en[k];
  return p ? s.replace(/\{(\w+)\}/g, (m, n: string) => (p[n] === undefined ? m : String(p[n]))) : s;
}
/** Prefix used by each mode's copy keys. */
export const PREFIX = {
  'chol-chhoung': 'chol',
  'bos-angkunh': 'bos',
  'teanh-proat': 'teanh',
  'leak-kanseng': 'leak',
  'chab-kon-khlaeng': 'chab',
  'sdaech-chong': 'sdaech',
  'kouh-traloak': 'kouh',
  'lort-antaek': 'lort',
  'kham-pekuok': 'kham',
  'ram-kaoey': 'ram',
  'boum-teuk': 'boum',
  pongrat: 'pong',
  'lout-bav': 'lout',
  'dandeum-sloek': 'sloek',
  'veay-kaom': 'kaom',
} as const satisfies Record<GameModeId, string>;
type Suffix = 'name' | 'card' | 'scoring' | 'people' | 'arcade' | 'classic' | 'src';
/** The two shell-striking versions have their own sources, separate from the race on shells. */
export const modeKey = (m: GameModeId, s: Suffix, v: VariantId = 'main'): CopyKey =>
  (m === 'kouh-traloak' && (v === 'claps' || v === 'classic') && ['people', 'arcade', 'src'].includes(s)
    ? `claps.${s}`
    : `${PREFIX[m]}.${s}`) as CopyKey;
