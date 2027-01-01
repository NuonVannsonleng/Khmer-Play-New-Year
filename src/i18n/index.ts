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
} as const satisfies Record<GameModeId, string>;
type Suffix = 'name' | 'card' | 'goal' | 'keys' | 'touch' | 'scoring' | 'people' | 'arcade' | 'src';
export const modeKey = (m: GameModeId, s: Suffix, v: VariantId = 'main'): CopyKey =>
  (v === 'claps' && ['goal', 'keys', 'touch', 'people', 'arcade', 'src'].includes(s)
    ? `claps.${s}`
    : `${PREFIX[m]}.${s}`) as CopyKey;
