import { BaseSim } from '../core/base';
import { clamp, type Rng, rng } from '../core/rng';
import { type Cmd, type Handoff, type MatchConfig, STEP, type PlayerStats } from '../core/types';
import { type Crossing, RULES as R, type Spot, armHeight, course, flight, heightAt, ideal, pathAt, takeoffWindow } from './rules';

export type Why = 'early' | 'late' | 'low';
export interface LortState {
  time: number;
  player: number;
  course: Crossing[];
  index: number;
  spot: Spot;
  y: number;
  jumpAt: number;
  airborne: boolean;
  arms: number[];
  hearts: number;
  over: boolean;
  hitAt: number;
  hitGap: number;
  lastClear: number;
  clean: boolean;
  why: Why | null;
}

export class LortSim extends BaseSim<LortState> {
  private s!: LortState;
  private bot!: Rng;
  private buffer = -9;
  private stats: PlayerStats[] = [];
  private finals: { score: number; clears: number }[] = [];
  private overT = 0;
  private botAt = -1;
  private botIdx = -1;
  constructor(
    c: MatchConfig,
    private headless = false,
  ) {
    super(c);
    this.init();
  }
  snapshot() {
    return this.s;
  }
  /** Bot scores after each crossing, so a solo player can race the same pattern. */
  timeline: number[] = [];
  private ghost: number[] = [];
  protected init() {
    this.stats = this.cfg.players.map(() => ({ clears: 0, clean: 0, early: 0, late: 0, low: 0 }));
    this.finals = [];
    this.hud.rounds = R.crossings;
    this.hud.roundUnit = 'hud.crossing';
    this.ghost = [];
    this.timeline = [];
    if (!this.local && !this.headless && this.isBot(1)) {
      const g = new LortSim({ ...this.cfg, players: [{ ...this.cfg.players[1] }], botSeed: this.cfg.seed + 911 }, true);
      for (let i = 0; i < 60 * 90 && !g.done; i++) g.fixedStep();
      this.ghost = g.timeline;
      this.finals[1] = g.finals[0];
      this.stats[1] = g.stats[0];
    }
    this.begin(0);
  }
  private begin(p: number) {
    this.bot = rng((this.cfg.botSeed ?? this.cfg.seed) + p, 'bot');
    this.buffer = -9;
    this.overT = 0;
    this.botIdx = -1;
    this.s = {
      time: 0,
      player: p,
      course: course(this.cfg.seed, this.cfg.difficulty, this.cfg.assist ? 1.15 : 1),
      index: 0,
      spot: { x: 0, z: 0, dx: 0, dz: 1 },
      y: 0,
      jumpAt: -9,
      airborne: false,
      arms: Array<number>(8).fill(R.rest),
      hearts: R.hearts,
      over: false,
      hitAt: -9,
      hitGap: -1,
      lastClear: -9,
      clean: false,
      why: null,
    };
    pathAt(this.s.course, 0, this.s.spot);
    Object.assign(this.hud, { turn: p, round: 1, scheme: 'jump', enabled: !this.isBot(p), hearts: R.hearts });
    this.say('lort.cue');
  }
  protected onReady(h: Handoff) {
    this.begin(h.to);
  }
  protected onInput(p: number, c: Cmd) {
    if (p !== this.s.player || this.isBot(p) || c.t !== 'down' || (c.k !== 'act' && c.k !== 'up')) return;
    this.press(c.ago ?? 0);
  }
  private press(ago: number) {
    const s = this.s;
    if (s.over) return;
    if (s.airborne) {
      this.buffer = s.time;
      return;
    }
    this.jump(ago);
  }
  private jump(ago: number) {
    const s = this.s;
    s.airborne = true;
    s.jumpAt = s.time - clamp(ago, 0, 0.05);
    this.buffer = -9;
    this.emit('jump', { p: s.player });
  }
  protected step() {
    const s = this.s;
    if (s.over) {
      this.overT += STEP;
      s.time += STEP;
      this.pose();
      if (this.overT > 2.3) this.next();
      return;
    }
    s.time += STEP;
    if (this.isBot(s.player)) this.think();
    if (s.airborne) {
      s.y = heightAt(s.time - s.jumpAt);
      if (s.time - s.jumpAt >= flight) {
        s.airborne = false;
        s.y = 0;
        this.emit('land', { p: s.player, x: s.spot.x, z: s.spot.z });
        if (s.time - this.buffer <= R.buffer) this.jump(0);
      }
    }
    this.pose();
    const c = s.course[s.index];
    if (!c) return;
    if (s.time >= c.t - c.tell && s.time - STEP < c.t - c.tell) this.emit('tell', { i: c.gap });
    if (s.time >= c.t) this.cross(c);
  }
  private pose() {
    const s = this.s;
    pathAt(s.course, s.time, s.spot);
    for (let g = 0; g < 8; g++) s.arms[g] = R.rest;
    for (let i = Math.max(0, s.index - 1); i < Math.min(s.course.length, s.index + 2); i++) {
      const c = s.course[i],
        h = armHeight(c, s.time);
      if (Math.abs(h - R.rest) > Math.abs(s.arms[c.gap] - R.rest)) s.arms[c.gap] = h;
    }
  }
  /** Feet against the arm segment at the instant the runner passes between the two sitters. */
  private cross(c: Crossing) {
    const s = this.s,
      S = this.stats[s.player],
      since = s.time - s.jumpAt,
      [late, early] = takeoffWindow(c.h),
      feet = s.airborne ? s.y : 0;
    const ok = feet > c.h || (s.airborne && since >= late - R.grace - (this.cfg.assist ? 0.05 : 0) && since < early);
    this.hud.round = Math.min(R.crossings, s.index + 2);
    if (ok) {
      const clean = Math.abs(since - ideal) <= R.cleanWin;
      s.clean = clean;
      s.lastClear = s.time;
      S.clears++;
      if (clean) S.clean++;
      this.award(`x${s.player}-${s.index}`, s.player, R.clear + (clean ? R.clean : 0));
      this.toast(clean ? 'lort.clean' : 'lort.clear', clean ? 'great' : 'good', { n: R.clear + (clean ? R.clean : 0) });
      this.emit('clear', { p: s.player, flag: clean });
    } else {
      s.why = !s.airborne ? (s.jumpAt > s.time - 1 ? 'early' : 'late') : since < late ? 'late' : 'low';
      S[s.why]++;
      s.hearts--;
      s.hitAt = s.time;
      s.hitGap = c.gap;
      s.airborne = false;
      s.y = 0;
      this.buffer = -9;
      this.hud.hearts = s.hearts;
      this.toast(s.why === 'early' ? 'lort.early' : s.why === 'late' ? 'lort.late' : 'lort.low', 'bad');
      this.emit('touch', { p: s.player, x: s.spot.x, z: s.spot.z });
    }
    this.timeline.push(this.hud.scores[s.player]);
    if (this.ghost.length) {
      const t = this.ghost[Math.min(s.index, this.ghost.length - 1)];
      this.hud.scores = [this.hud.scores[0], t];
    }
    s.index++;
    if (s.index % R.perTier === 0 && s.index < R.crossings && s.hearts > 0) {
      this.say('lort.faster');
      this.emit('tier', { i: s.index / R.perTier });
    }
    if (s.index >= R.crossings || s.hearts <= 0) {
      s.over = true;
      this.hud.enabled = false;
      if (this.ghost.length) this.hud.scores = [this.hud.scores[0], this.ghost[this.ghost.length - 1]];
      this.finals[s.player] = { score: this.hud.scores[s.player], clears: S.clears };
      this.say(null);
      this.emit(s.hearts > 0 ? 'finish' : 'out', { p: s.player });
      this.emit('roundEnd', { i: s.player });
    }
  }
  private think() {
    const s = this.s,
      c = s.course[s.index];
    if (!c || s.airborne) return;
    if (this.botIdx !== s.index) {
      this.botIdx = s.index;
      const e = { easy: 0.215, normal: 0.17, hard: 0.12 }[this.cfg.difficulty] * (1 + c.tier * 0.25),
        g = (this.bot() + this.bot() + this.bot() - 1.5) / 0.75;
      this.botAt = c.t - ideal + g * e;
    }
    if (s.time >= this.botAt) this.press(0);
  }
  private next() {
    const s = this.s;
    if (this.headless) {
      this.finals[0] ??= { score: this.hud.scores[0], clears: 0 };
      this.done = true;
      return;
    }
    if (this.local && s.player === 0) {
      if (!this.pass(1, 'handoff.same', false)) this.begin(1);
      return;
    }
    const a = this.stats[0],
      f = this.finals;
    this.finish({
      scores: this.hud.scores,
      stats: this.stats,
      statKey: 'lort.stat',
      unit: 'unit.points',
      record: [...this.hud.scores],
      tip: a.early > a.late ? 'lort.tipEarly' : a.late || a.low ? 'lort.tipLate' : a.clean > 9 ? 'lort.tipGood' : 'lort.tipClean',
      rank: (x, y) => this.hud.scores[y] - this.hud.scores[x] || (f[y]?.clears ?? 0) - (f[x]?.clears ?? 0),
    });
  }
}
