import type { GameModeId, VariantId } from '@/games/core/types';
import { type CopyKey, translate } from '@/i18n';
import { howKey } from '@/ui/how';
import { RULES } from './rules';
import { type Spoken, VOICES } from './voices';

/** One moment of a lesson: either a person speaking, or a short line to read. */
export type Line = { voice: Spoken } | { read: CopyKey };
const spoken = (k: keyof typeof VOICES): Spoken[] => VOICES[k];
/** Recordings that explain this game. The shell recordings describe the knocking dance, not the race. */
export function voicesFor(mode: GameModeId, variant: VariantId): Spoken[] {
  if (mode === 'kouh-traloak' && variant !== 'classic' && variant !== 'claps') return [];
  return mode in VOICES ? spoken(mode as keyof typeof VOICES) : [];
}
/** True when a recorded speaker explains how this game is played. Bottle filling is only named, never explained. */
export const narrated = (mode: GameModeId, variant: VariantId) => mode !== 'boum-teuk' && voicesFor(mode, variant).length > 0;
/** What people say about the game first, then the three things you do here. */
export function lessonFor(mode: GameModeId, variant: VariantId): Line[] {
  const own = voicesFor(mode, variant),
    talk = narrated(mode, variant) ? own : [...own, ...spoken('newyear').slice(own.length ? 1 : 0, 2)];
  return [...talk.map((voice) => ({ voice })), ...([1, 2, 3] as const).map((n) => ({ read: howKey(mode, variant, n) }))];
}
/** The rules and the buttons, said in Khmer: what the tutorial goes through before a game. */
export const rulesFor = (mode: GameModeId, variant: VariantId): Line[] =>
  ([1, 2, 3] as const).map((n) => ({ read: howKey(mode, variant, n) }));
/** The recording that goes with a line, if it has one. */
export function said(l: Line): { file: string; sec: number; km: string } | null {
  if ('voice' in l) return l.voice;
  const r = RULES[l.read];
  return r ? { ...r, km: translate('km', l.read) } : null;
}
