import { cos } from '../core/dmath';
import { BaseSim } from '../core/base';
import { TAU, approach, clamp, lerp, type Rng, rng, wrapAngle } from '../core/rng';
import { type Cmd, type Difficulty, type Handoff, type MatchConfig, STEP, type PlayerStats, type Tone } from '../core/types';
import type { CopyKey } from '@/i18n/en';
import { RULES as R, flight, gapAngle, heightAt } from './rules';

/**
 * A seated ring with linked hands. The jumper picks any gap and the moment; the ring lifts its arms to touch.
 * A touch ends the turn and the other side jumps. Ours: first to three, and one button for every arm.
 */
export const CLASSIC = {
  target: 3,
  each: 5,
  maxTries: 26,
  /** seconds to choose a gap */ patience: 14,
  outer: 2.34,
  inner: 0.72,
  roam: 1.75,
  raised: 0.64,
  lift: 0.17,
  /** nobody can hold linked arms high for long */ hold: 0.95,
  rest: { easy: 1.3, normal: 0.7, hard: 0.36 } as Record<Difficulty, number>,
  /** arms that drop only to spring back up; they do not sag like tired ones */ bluff: {
    easy: 0,
    normal: 0.38,
    hard: 0.6,
  } as Record<Difficulty, number>,
  /** the player's own side: one raise, then a pause */ myHold: 0.72,
  myRest: 0.85,
  crouch: { easy: 0.36, normal: 0.25, hard: 0.15 } as Record<Difficulty, number>,
  react: { easy: [0.34, 0.6], normal: [0.2, 0.42], hard: [0.1, 0.24] } as Record<Difficulty, [number, number]>,
  feint: { easy: 0.15, normal: 0.5, hard: 0.8 } as Record<Difficulty, number>,
} as const;
/** when the feet pass over the joined hands */
export const crossAt = flight * ((CLASSIC.outer - R.ring * cos(Math.PI / 8)) / (CLASSIC.outer - CLASSIC.inner));
export interface LortClassicState {
  kind: 'classic';
  phase: 'ready' | 'roam' | 'crouch' | 'air' | 'in' | 'trip' | 'out';
  pt: number;
  /** who holds the controls */ player: number;
  jumper: number;
  a: number;
  r: number;
  y: number;
  spin: number;
  gap: number;
  arms: number[];
  /** arms that cannot be lifted yet */ tired: number[];
  guard: boolean;
  tries: number;
}
export const nearGap = (a: number) => (Math.round((a / TAU) * 8 - 0.5) + 16) % 8;
export class LortClassicSim extends BaseSim<LortClassicState> {
  private s!: LortClassicState;
  private bot!: Rng;
  private held = { l: false, r: false };
  private up: number[] = [];
  private wait: number[] = [];
  private stats: PlayerStats[] = [];
  private goal = 0;
  private pause = 0;
  private feints = 0;
  private fake = false;
  private from = 0;
  private touched = false;
  private buffered = -9;
  constructor(c: MatchConfig) {
    super(c);
    this.init();
  }
  snapshot() {
    return this.s;
  }
  protected init() {
    this.bot = rng(this.cfg.seed, 'ring');
    this.stats = this.cfg.players.map(() => ({ ins: 0, stops: 0, touched: 0 }));
    this.hud.rounds = this.local ? CLASSIC.each * 2 : CLASSIC.target;
    this.hud.roundUnit = this.local ? 'hud.turn' : 'hud.toThree';
    this.s = {
      kind: 'classic',
      phase: 'ready',
      pt: 0,
      player: 0,
      jumper: 0,
      a: 0,
      r: CLASSIC.outer,
      y: 0,
      spin: 0,
      gap: 0,
      arms: [],
      tired: [],
      guard: false,
      tries: 0,
    };
    this.turn(0);
  }
  private get botJumps() {
    return this.isBot(this.s.jumper);
  }
  private turn(jumper: number) {
    const s = this.s;
    s.jumper = jumper;
    s.player = this.local ? jumper : this.live ? 1 - jumper : 0;
    s.guard = this.live || (!this.local && jumper !== 0 && !this.isBot(0));
    s.phase = 'ready';
    s.pt = 0;
    s.a = 0.3;
    s.r = CLASSIC.outer;
    s.y = s.spin = 0;
    s.arms = Array<number>(8).fill(R.rest);
    s.tired = Array<number>(8).fill(0);
    this.up = Array<number>(8).fill(-1);
    this.wait = Array<number>(8).fill(0);
    this.held = { l: false, r: false };
    this.touched = false;
    this.hud.turn = s.player;
    this.hud.enabled = s.guard || !this.isBot(jumper);
    this.hud.scheme = s.guard ? 'guard' : 'circleJump';
    this.say(s.guard ? 'lort.c.guard' : 'lort.c.jump');
    if (this.live) {
      this.seat(jumper, 'circleJump', 'lort.c.jump');
      this.seat(1 - jumper, 'guard', 'lort.c.guard');
    }
    this.plan();
  }
  private plan() {
    this.goal = this.s.a + this.bot.sign() * (0.5 + this.bot() * 2.2);
    this.pause = this.bot.range(0.35, 1.0);
    this.feints = this.bot() < CLASSIC.feint[this.cfg.difficulty] ? 1 : 0;
  }
  protected onReady(h: Handoff) {
    this.turn(h.to);
  }
  protected onInput(p: number, c: Cmd) {
    const s = this.s;
    const jumps = this.live && p === s.jumper;
    if (this.isBot(p) || (p !== s.player && !jumps)) return;
    if ((c.t === 'down' || c.t === 'up') && (!this.live || jumps)) {
      if (c.k === 'left') this.held.l = c.t === 'down';
      if (c.k === 'right') this.held.r = c.t === 'down';
    }
    if (c.t !== 'down' || (c.k !== 'act' && c.k !== 'up')) return;
    if (s.guard && !jumps) {
      if (s.phase !== 'in' && s.phase !== 'trip' && s.phase !== 'out') this.raiseAll();
    } else if (s.phase === 'roam') this.leap();
    else this.buffered = this.t;
  }
  private raiseAll() {
    const s = this.s;
    if (s.tired[0] > 0 || this.up[0] >= 0) return;
    for (let g = 0; g < 8; g++) this.up[g] = 0;
    this.emit('raise', { p: s.player });
  }
  private leap() {
    const s = this.s;
    s.gap = nearGap(s.a);
    this.from = s.a;
    s.phase = 'air';
    s.pt = 0;
    s.spin = 0;
    this.touched = false;
    s.tries++;
    this.emit('jump', { p: s.jumper });
    if (!s.guard) this.defend(s.gap, true);
  }
  /** Seated friends watch whoever is in front of them. */
  private defend(g: number, jump: boolean) {
    const k = CLASSIC.react[this.cfg.difficulty];
    if (this.up[g] >= 0 || this.s.tired[g] > 0) return;
    const d = this.bot.range(...k) * (jump ? 0.9 : 1) + (this.cfg.assist ? 0.08 : 0);
    if (!this.wait[g] || this.wait[g] > d) this.wait[g] = d;
  }
  private moveArms() {
    const s = this.s,
      mine = s.guard,
      hold = mine ? CLASSIC.myHold : CLASSIC.hold,
      rest = mine ? CLASSIC.myRest : CLASSIC.rest[this.cfg.difficulty] * (this.cfg.assist ? 1.25 : 1);
    for (let g = 0; g < 8; g++) {
      if (s.tired[g] > 0) s.tired[g] = Math.max(0, s.tired[g] - STEP);
      if (this.wait[g] > 0 && this.up[g] < 0 && !s.tired[g]) {
        this.wait[g] -= STEP;
        if (this.wait[g] <= 0) {
          this.wait[g] = 0;
          this.up[g] = 0;
          this.emit('tell', { i: g });
        }
      }
      if (this.up[g] >= 0) {
        this.up[g] += STEP;
        if (this.up[g] > hold) {
          this.up[g] = -1;
          if (!mine && this.bot() < CLASSIC.bluff[this.cfg.difficulty]) this.wait[g] = this.bot.range(0.3, 0.44);
          else s.tired[g] = rest;
        }
      }
      const u = this.up[g],
        k = u < 0 ? 0 : clamp(u / CLASSIC.lift, 0, 1),
        want = lerp(R.rest, CLASSIC.raised, k * k * (3 - 2 * k));
      s.arms[g] = u >= 0 ? Math.max(s.arms[g], want) : approach(s.arms[g], R.rest, 2.6 * STEP);
    }
  }
  protected step() {
    const s = this.s;
    s.pt += STEP;
    this.hud.time = null;
    this.moveArms();
    if (s.phase === 'ready') {
      if (s.pt > 0.9) this.roam();
    } else if (s.phase === 'roam') {
      if (this.botJumps) this.think();
      else {
        const d = (this.held.r ? 1 : 0) - (this.held.l ? 1 : 0);
        s.spin = approach(s.spin, d * CLASSIC.roam, 9 * STEP);
        s.a += s.spin * STEP;
        // ours: the ring will not wait all day
        this.hud.time = Math.max(0, CLASSIC.patience - s.pt);
        if (this.t - this.buffered < 0.1 || s.pt >= CLASSIC.patience) this.leap();
      }
      if (!s.guard && s.phase === 'roam') this.defend(nearGap(s.a), false);
    } else if (s.phase === 'crouch') {
      // a tired ring is jumped at once
      if (
        s.pt >
        CLASSIC.crouch[this.cfg.difficulty] * (this.fake ? 1.9 : 1) * (s.guard && s.tired[0] > 0.25 && !this.fake ? 0.55 : 1)
      ) {
        if (this.fake) {
          this.fake = false;
          this.pause = this.bot.range(0.12, 0.6);
          this.roam();
        } else this.leap();
      }
    } else if (s.phase === 'air') this.fly();
    else if (s.phase === 'in') {
      if (s.pt > 1.15) {
        s.phase = 'out';
        s.pt = 0;
      }
    } else if (s.phase === 'out') {
      s.r = approach(s.r, CLASSIC.outer, 2.1 * STEP);
      if (s.r >= CLASSIC.outer) this.after();
    } else if (s.phase === 'trip') {
      s.r = approach(s.r, CLASSIC.outer, 1.1 * STEP);
      if (s.pt > 1.9) this.after();
    }
  }
  private roam() {
    this.s.phase = 'roam';
    this.s.pt = 0;
  }
  private think() {
    const s = this.s,
      d = this.goal - s.a;
    if (Math.abs(d) > 0.04) {
      s.spin = approach(s.spin, Math.sign(d) * 1.45, 8 * STEP);
      s.a += Math.sign(d) * Math.min(Math.abs(d), Math.abs(s.spin) * STEP);
      return;
    }
    s.spin = 0;
    this.pause -= STEP;
    if (this.pause > 0) return;
    const g = nearGap(s.a);
    if (this.up[g] >= 0 || s.arms[g] > 0.4) return;
    this.fake = this.feints > 0;
    this.feints--;
    s.phase = 'crouch';
    s.pt = 0;
    this.emit('crouch', { p: s.jumper });
  }
  private fly() {
    const s = this.s,
      u = clamp(s.pt / flight, 0, 1),
      was = s.pt - STEP;
    s.a = this.from + wrapAngle(gapAngle(s.gap) - this.from) * clamp(u / 0.42, 0, 1);
    s.r = lerp(CLASSIC.outer, CLASSIC.inner, u);
    s.y = heightAt(s.pt);
    if (was < crossAt && s.pt >= crossAt && s.arms[s.gap] > s.y - 0.035) {
      this.touched = true;
      s.phase = 'trip';
      s.pt = 0;
      s.y = 0;
      const J = s.jumper,
        G = 1 - J;
      this.stats[J].touched++;
      if (this.stats[G]) this.stats[G].stops++;
      this.news('lort.c.touch', 'bad', 'lort.c.stop', 'great');
      this.say(null);
      this.emit('touch', { p: J, i: s.gap });
      this.emit('roundEnd', { i: s.tries });
      return;
    }
    if (s.pt >= flight) {
      s.phase = 'in';
      s.pt = 0;
      s.y = 0;
      this.stats[s.jumper].ins++;
      this.award(`in${s.tries}`, s.jumper, 1);
      this.news('lort.c.in', 'great', 'lort.c.botIn', 'bad');
      this.emit('land', { p: s.jumper });
      this.emit('clear', { p: s.jumper, flag: true, i: s.gap });
      this.emit('roundEnd', { i: s.tries });
    }
  }
  /** The jumper and the ring hear about the same moment from their own side. */
  private news(jump: CopyKey, a: Tone, ring: CopyKey, b: Tone) {
    const s = this.s;
    if (this.live) {
      this.seat(s.jumper, 'none', null);
      this.seat(1 - s.jumper, 'none', null);
      this.tell(s.jumper, jump, a);
      this.tell(1 - s.jumper, ring, b);
    } else if (s.guard) this.toast(ring, b);
    else this.toast(jump, a);
  }
  private after() {
    const s = this.s,
      sc = this.hud.scores;
    if (this.local) {
      this.hud.round = Math.min(CLASSIC.each * 2, s.tries + 1);
      if (s.tries >= CLASSIC.each * 2) return this.end();
      if (s.tries === CLASSIC.each) {
        if (!this.pass(1, 'handoff.same', false)) this.turn(1);
      } else this.turn(s.jumper);
      return;
    }
    if (Math.max(...sc) >= CLASSIC.target || s.tries >= CLASSIC.maxTries) return this.end();
    this.turn(this.touched ? 1 - s.jumper : s.jumper);
  }
  private end() {
    const a = this.stats[this.viewer],
      sc = this.hud.scores;
    this.finish({
      scores: sc,
      stats: this.stats,
      statKey: 'lort.c.stat',
      unit: 'unit.points',
      record: [...sc],
      tip: a.touched > a.stops ? 'lort.c.tipJump' : 'lort.c.tipGuard',
    });
  }
}
