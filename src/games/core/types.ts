import type { CopyKey } from '@/i18n/en';

export const MODE_IDS = [
  'chol-chhoung',
  'bos-angkunh',
  'teanh-proat',
  'leak-kanseng',
  'chab-kon-khlaeng',
  'sdaech-chong',
  'kouh-traloak',
  'lort-antaek',
  'kham-pekuok',
  'ram-kaoey',
  'boum-teuk',
  'pongrat',
  'lout-bav',
  'dandeum-sloek',
  'veay-kaom',
] as const;
export type GameModeId = (typeof MODE_IDS)[number];
/** classic is the documented form. The others are digital versions, kept apart and labelled. */
export const VARIANT_IDS = ['classic', 'main', 'challenges', 'claps', 'race'] as const;
export type VariantId = (typeof VARIANT_IDS)[number];
export type Difficulty = 'easy' | 'normal' | 'hard';
export const AVATARS = ['dara', 'vannak', 'sreypov', 'rith', 'bopha', 'sokha', 'maly', 'chan', 'veha'] as const;
export type AvatarId = (typeof AVATARS)[number];
const GIRLS: readonly string[] = ['dara', 'sreypov', 'bopha', 'maly'];
export const isGirl = (a: string) => GIRLS.includes(a);

export interface Player {
  id: string;
  displayName: string;
  avatar: AvatarId;
  team: 0 | 1;
  kind: 'human' | 'bot';
  ready: boolean;
  /** hats and such from the shop; only for looks */ wear?: string[];
}
export interface MatchConfig {
  matchId: string;
  mode: GameModeId;
  variant: VariantId;
  players: Player[];
  difficulty: Difficulty;
  assist: boolean;
  practice: boolean;
  seed: number;
  /** separates a simulated rival's choices from the shared course */ botSeed?: number;
  /** people on separate phones */ online?: boolean;
  /** online, and both act at the same moment instead of taking turns */ live?: boolean;
}
export interface RoundResult {
  matchId: string;
  roundId: number;
  modeId: GameModeId;
  scores: number[];
  winnerIds: string[];
  tie: boolean;
  stats: Record<string, number>;
  seed: number;
  duration: number;
}

/** Semantic buttons shared by keyboard, pointer and touch. Key repeat is removed before it reaches a simulation. */
export type Btn = 'left' | 'right' | 'up' | 'down' | 'act' | 'alt';
export type Cmd =
  | { t: 'down' | 'up'; k: Btn; /** seconds before this tick that the press really happened */ ago?: number }
  | { t: 'axis'; x: number; y: number }
  /** Slingshot drag in court space: metres pulled back from the target (x) and sideways (y). */
  | { t: 'drag'; phase: 'move' | 'end' | 'cancel'; x: number; y: number }
  | { t: 'set'; name: string; v: number }
  | { t: 'choose'; i: number }
  | { t: 'ready' };

export type Params = Record<string, string | number>;
export interface Msg {
  k: CopyKey;
  p?: Params;
}
export type Tone = 'good' | 'great' | 'bad' | 'info';
export type Scheme =
  | 'none'
  | 'aim'
  | 'catch'
  | 'flick'
  | 'knock'
  | 'throw'
  | 'dodge'
  | 'tug'
  | 'sit'
  | 'hunt'
  | 'circleJump'
  | 'guard'
  | 'pull'
  | 'circle'
  | 'drop'
  | 'check'
  | 'sprint'
  | 'stick'
  | 'choose'
  | 'beats'
  | 'clap'
  | 'jump'
  | 'echo'
  | 'perform'
  | 'vote'
  | 'decree'
  | 'bite'
  | 'dance'
  | 'sip'
  | 'pour'
  | 'tap'
  | 'swap'
  | 'hop'
  | 'snatch'
  | 'blind';
export interface Meter {
  k: CopyKey;
  v: number;
  tone: Tone;
  mark?: number;
}
export interface Handoff {
  to: number;
  note: CopyKey;
  secret: boolean;
}
/** Everything the flat interface needs. Simulations own it, React reads a throttled copy. */
export interface Hud {
  practice: boolean;
  turn: number;
  round: number;
  rounds: number;
  roundUnit: CopyKey;
  scores: number[];
  /** big teams: what each side has */ teams?: [number, number];
  time: number | null;
  caption: Msg | null;
  toast: (Msg & { id: number; tone: Tone }) | null;
  scheme: Scheme;
  enabled: boolean;
  meters: Meter[];
  hearts: number | null;
  wind: number | null;
  target: { who: number; score: number; live: boolean } | null;
  choices: number[] | null;
  extra: Params;
  /** online, while someone else plays: who */ watching?: number;
}
export interface GameEvent {
  id: number;
  tick: number;
  type: string;
  p?: number;
  x?: number;
  y?: number;
  z?: number;
  v?: number;
  i?: number;
  flag?: boolean;
}
export interface PlayerStats {
  [k: string]: number;
}
export interface Outcome {
  scores: number[];
  winners: number[];
  /** the team that won, -1 when the teams are level; not set when everyone plays for themselves */ side?: number;
  tie: boolean;
  stats: PlayerStats[];
  statKey: CopyKey;
  tip: CopyKey;
  unit: CopyKey;
  /** best-record value of each player, higher is better */ record: number[];
}

export interface Sim<S = unknown> {
  readonly cfg: MatchConfig;
  readonly tick: number;
  readonly hud: Hud;
  readonly handoff: Handoff | null;
  readonly done: boolean;
  /** whose eyes this device shows the match through. Never part of the match itself. */ viewer: number;
  /** the controls and words for this device */ look(): Hud;
  input(player: number, cmd: Cmd): void;
  fixedStep(): GameEvent[];
  snapshot(): S;
  outcome(): Outcome | null;
  reset(): void;
  dispose(): void;
}
export const STEP = 1 / 60;
