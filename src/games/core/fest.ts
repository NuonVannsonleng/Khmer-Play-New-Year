import type { CopyKey } from '@/i18n/en';
import { BaseSim } from './base';
import { exp, hypot } from './dmath';
import { clamp, type Rng, rng } from './rng';
import {
  type Btn,
  type Cmd,
  type Difficulty,
  type Handoff,
  type Hud,
  type Params,
  type PlayerStats,
  type Scheme,
  STEP,
  type Tone,
} from './types';

export interface Keys {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  act: boolean;
  ax: number;
  ay: number;
}
const noKeys = (): Keys => ({ left: false, right: false, up: false, down: false, act: false, ax: 0, ay: 0 });
/** How good a computer friend is: reaction in seconds, steps a second, how often something goes wrong. */
export const SKILL: Record<Difficulty, { react: [number, number]; pace: number; slip: number; aim: number }> = {
  easy: { react: [0.5, 0.95], pace: 3.1, slip: 0.16, aim: 0.55 },
  normal: { react: [0.34, 0.66], pace: 4.1, slip: 0.09, aim: 0.76 },
  hard: { react: [0.24, 0.44], pace: 5.3, slip: 0.04, aim: 0.92 },
};
/** Running on two buttons: left, right, left, right. */
export interface Legs {
  v: number;
  foot: 'left' | 'right';
  /** seconds since the last step */ since: number;
  trip: number;
  steps: number;
}
export const LEGS = { gain: 2, top: 5.2, drag: 1.9, tripped: 0.45 } as const;
export const legs = (): Legs => ({ v: 0, foot: 'left', since: 9, trip: 0, steps: 0 });
/** Returns false for the wrong foot, which costs speed. */
export function stride(l: Legs, side: 'left' | 'right'): boolean {
  if (l.trip > 0) return false;
  const ok = side === l.foot;
  if (ok) {
    l.v += LEGS.gain * (1 - l.v / LEGS.top);
    l.foot = side === 'left' ? 'right' : 'left';
    l.steps++;
  } else l.v *= 0.6;
  l.since = 0;
  return ok;
}
export function legStep(l: Legs) {
  l.since += STEP;
  l.trip = Math.max(0, l.trip - STEP);
  l.v *= exp(-LEGS.drag * STEP * (l.trip > 0 ? 3 : 1));
}

/**
 * Games where everybody acts at the same moment. Person i is always character i. Alone, the others are computer
 * friends. Two people sharing one device each have a full go against the same friends, and the results are compared.
 */
export abstract class FestSim<S extends { phase: string; pt: number }> extends BaseSim<S> {
  protected s!: S;
  protected keys: Keys[] = [];
  protected bot!: Rng;
  protected env!: Rng;
  protected stats: PlayerStats[] = [];
  snapshot() {
    return this.s;
  }
  /** whose eyes the picture follows */
  get eyes() {
    return this.live ? this.viewer : this.hud.turn;
  }
  get skill() {
    return SKILL[this.cfg.difficulty];
  }
  /** a person is moving this character right now */
  hand(i: number) {
    return i < this.cfg.players.length && !this.isBot(i) && (this.live || i === this.hud.turn);
  }
  protected get hands() {
    return this.cfg.players.map((_, i) => i).filter((i) => this.hand(i));
  }
  protected init() {
    this.stats = this.cfg.players.map(() => this.blank());
    this.keys = this.cfg.players.map(noKeys);
    this.open(0);
  }
  /** Both people on a shared device meet exactly the same friends. */
  protected open(player: number) {
    this.bot = rng(this.cfg.seed, 'fest-bot');
    this.env = rng(this.cfg.seed, 'fest-env');
    this.keys = this.cfg.players.map(noKeys);
    this.hud.turn = player;
    this.begin(player);
  }
  protected abstract blank(): PlayerStats;
  /** A new go, from the start. */ protected abstract begin(player: number): void;
  protected abstract press(i: number, k: Btn, ago: number): void;
  protected lift(i: number, k: Btn) {
    void i;
    void k;
  }
  protected onReady(h: Handoff) {
    this.open(h.to);
  }
  protected onInput(p: number, c: Cmd) {
    if (!this.hand(p)) return;
    const k = this.keys[p];
    if (c.t === 'axis') {
      const l = hypot(c.x, c.y);
      k.ax = l > 1 ? c.x / l : c.x;
      k.ay = l > 1 ? c.y / l : c.y;
    } else if (c.t === 'down' || c.t === 'up') {
      if (c.k !== 'alt') k[c.k] = c.t === 'down';
      if (c.t === 'down') this.press(p, c.k, clamp(c.ago ?? 0, 0, 0.12));
      else this.lift(p, c.k);
    }
  }
  /** Where the stick or the arrow keys point. */
  protected dir(i: number): [number, number] {
    const k = this.keys[i];
    let x = k.ax + (k.right ? 1 : 0) - (k.left ? 1 : 0),
      y = k.ay + (k.down ? 1 : 0) - (k.up ? 1 : 0);
    const l = hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    return [x, y];
  }
  /** Buttons and one line of advice for one person. */
  protected ctl(i: number, scheme: Scheme, k: CopyKey | null, more: Partial<Hud> = {}, p?: Params) {
    if (this.live) {
      if (i < this.cfg.players.length) this.seat(i, scheme, k, more, p);
    } else if (i === this.hud.turn) {
      this.hud.scheme = scheme;
      this.hud.enabled = scheme !== 'none' && !this.isBot(i);
      this.say(k, p);
      Object.assign(this.hud, more);
    }
  }
  protected all(scheme: Scheme, k: CopyKey | null, more: Partial<Hud> = {}, p?: Params) {
    this.cfg.players.forEach((_, i) => this.ctl(i, scheme, k, more, p));
  }
  protected note(i: number, k: CopyKey, tone: Tone, p?: Params) {
    if (this.live) {
      if (i < this.cfg.players.length) this.tell(i, k, tone, p);
    } else if (i === this.hud.turn) this.toast(k, tone, p);
  }
  /** The first person of a shared device is done: hand it over. Returns true while there is another go to play. */
  protected another() {
    if (!this.local || this.hud.turn !== 0) return false;
    if (!this.pass(1, 'handoff.same', false)) this.open(1);
    return true;
  }
}
/** Scores that belong to the person playing now, and to a computer friend only when nobody shares the device. */
export const counts = (sim: { local: boolean; hand(i: number): boolean }, i: number) => !sim.local || sim.hand(i);
