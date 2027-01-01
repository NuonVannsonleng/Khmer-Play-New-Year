import { sq } from '../core/dmath';
import { BaseSim } from '../core/base';
import { clamp, type Rng, rng } from '../core/rng';
import { type Cmd, type Difficulty, type Handoff, type MatchConfig, STEP, type PlayerStats } from '../core/types';
import type { KouhState, Track } from './sim';

/** Two shells, two cords, a finish line. Steady feet are quicker than hurried ones. */
export const RACE = {
  steps: 34,
  /** steps closer together than this cost balance */ easy: 0.34,
  cost: 0.15,
  recover: 0.52,
  same: 0.22,
  stall: 0.85,
} as const;
const PACE: Record<Difficulty, { gap: number; spread: number; slip: number }> = {
  easy: { gap: 0.46, spread: 0.09, slip: 0.05 },
  normal: { gap: 0.375, spread: 0.06, slip: 0.035 },
  hard: { gap: 0.325, spread: 0.035, slip: 0.018 },
};
const fresh = (): Track => ({
  score: 0,
  streak: 0,
  best: 0,
  perfect: 0,
  good: 0,
  miss: 0,
  hits: 0,
  lastT: -9,
  lastLane: 1,
  lastGrade: 'good',
  steps: 0,
});
/** What one step costs: gentle at an easy pace, steep when rushed. */
export const stepCost = (gap: number) => RACE.cost * sq(RACE.easy / Math.max(0.09, gap));

export class RaceSim extends BaseSim<KouhState> {
  readonly claps = false;
  private s!: KouhState;
  private bot!: Rng;
  private balance = 1;
  private down = 0;
  private rivalAt = 0;
  private ghost: { t: number; lane: 0 | 1; ok: boolean }[] = [];
  private log: { t: number; lane: 0 | 1; ok: boolean }[] = [];
  private gi = 0;
  private finals: { time: number }[] = [];
  private stats: PlayerStats[] = [];
  private overT = 0;
  private selfAt = 0.3;
  constructor(c: MatchConfig) {
    super(c);
    this.init();
  }
  snapshot() {
    return this.s;
  }
  protected init() {
    this.stats = this.cfg.players.map(() => ({ steps: 0, wobbles: 0 }));
    this.finals = [];
    this.ghost = [];
    this.hud.rounds = this.local ? 2 : 1;
    this.hud.roundUnit = 'hud.turn';
    this.begin(0);
  }
  private begin(p: number) {
    this.bot = rng(this.cfg.seed, 'race');
    this.ghost = p === 1 ? this.log : [];
    this.log = [];
    this.gi = 0;
    this.balance = 1;
    this.down = 0;
    this.overT = 0;
    this.rivalAt = 0.35;
    this.selfAt = 0.3;
    this.s = {
      time: 0,
      player: p,
      chart: { notes: [], end: 99, scored: RACE.steps, phrases: [] },
      judged: new Map(),
      me: fresh(),
      rival: fresh(),
      rivalIndex: this.local ? (p === 1 ? 0 : null) : this.cfg.players[1] ? 1 : null,
      over: false,
      claps: false,
      nextPos: 0,
      lastErr: 0,
    };
    Object.assign(this.hud, { turn: p, round: p + 1, scheme: 'sprint', enabled: !this.isBot(p), time: null });
    this.say('race.cue');
    this.emit('chart');
  }
  protected onReady(h: Handoff) {
    this.begin(h.to);
  }
  protected onInput(p: number, c: Cmd) {
    if (p !== this.s.player || this.isBot(p) || c.t !== 'down' || (c.k !== 'left' && c.k !== 'right')) return;
    this.foot(c.k === 'left' ? 0 : 1);
  }
  private tread(T: Track, lane: 0 | 1, ok: boolean) {
    T.steps++;
    T.lastLane = lane;
    T.lastT = this.s.time;
    T.lastGrade = ok ? 'good' : 'miss';
    if (ok) T.hits++;
  }
  private foot(lane: 0 | 1) {
    const s = this.s,
      T = s.me;
    if (s.over || this.down > 0) return;
    if (T.steps > 0 && lane === T.lastLane) {
      this.balance = Math.max(0, this.balance - RACE.same);
      this.say('race.same');
      this.emit('stray', { i: lane });
      if (this.balance <= 0) this.wobble();
      return;
    }
    const gap = T.lastT < 0 ? 1 : s.time - T.lastT;
    this.balance -= stepCost(gap) * (this.cfg.assist ? 0.72 : 1);
    if (this.balance <= 0) return this.wobble();
    this.tread(T, lane, true);
    this.log.push({ t: s.time, lane, ok: true });
    this.stats[s.player].steps++;
    this.emit('knock', { p: s.player, i: lane, v: 0.75, flag: true });
    if (this.balance > 0.4) this.say('race.cue');
  }
  /** Lost balance: a foot touches the ground, and the racer has to settle before going on. */
  private wobble() {
    const s = this.s;
    this.balance = 0.55;
    this.down = RACE.stall;
    this.stats[s.player].wobbles++;
    s.me.steps++;
    s.me.lastGrade = 'miss';
    this.log.push({ t: s.time, lane: s.me.lastLane, ok: false });
    this.toast('race.wobble', 'bad');
    this.emit('wobble', { p: s.player });
  }
  protected step() {
    const s = this.s;
    if (s.over) {
      this.overT += STEP;
      if (this.overT > 2.5) this.next();
      return;
    }
    s.time += STEP;
    this.down = Math.max(0, this.down - STEP);
    this.balance = Math.min(1, this.balance + RACE.recover * STEP);
    if (this.isBot(s.player) && s.time >= this.selfAt) {
      this.foot(s.me.lastLane === 0 ? 1 : 0);
      this.selfAt = s.time + 0.37;
    }
    if (this.local) {
      while (this.gi < this.ghost.length && this.ghost[this.gi].t <= s.time) {
        const g = this.ghost[this.gi++];
        this.tread(s.rival, g.lane, g.ok);
      }
    } else if (s.rivalIndex !== null && s.time >= this.rivalAt && s.rival.hits < RACE.steps) {
      const k = PACE[this.cfg.difficulty],
        slip = this.bot() < k.slip;
      if (slip) {
        s.rival.steps++;
        s.rival.lastGrade = 'miss';
        this.stats[1].wobbles++;
        this.rivalAt = s.time + RACE.stall;
      } else {
        this.tread(s.rival, s.rival.lastLane === 0 ? 1 : 0, true);
        this.stats[1].steps++;
        this.emit('rivalKnock', { i: s.rival.lastLane, flag: true });
        this.rivalAt = s.time + k.gap + this.bot.range(-k.spread, k.spread);
        if (s.rival.hits >= RACE.steps) this.finals[1] = { time: s.time };
      }
    }
    this.hud.meters = [
      {
        k: 'race.balance',
        v: clamp(this.balance, 0, 1),
        tone: this.balance < 0.35 ? 'bad' : this.balance < 0.6 ? 'great' : 'good',
        mark: 0.35,
      },
    ];
    const clock = Math.round(s.time * 10) / 10;
    this.hud.scores = this.hud.scores.map((v, i) =>
      i === s.player ? clock : this.local ? v : Math.round((this.finals[1]?.time ?? s.time) * 10) / 10,
    );
    if (s.me.hits >= RACE.steps || s.time > 60) this.over();
  }
  private over() {
    const s = this.s;
    s.over = true;
    this.hud.enabled = false;
    this.hud.meters = [];
    this.finals[s.player] = { time: s.time };
    if (!this.local && this.finals[1] === undefined) {
      const k = PACE[this.cfg.difficulty];
      this.finals[1] = { time: Math.max(s.time + 0.1, s.time + (RACE.steps - s.rival.hits) * k.gap) };
      this.hud.scores = [this.hud.scores[0], Math.round(this.finals[1].time * 10) / 10];
    }
    s.me.score = s.time <= (this.finals[1 - s.player]?.time ?? 99) ? 1 : 0;
    this.say(null);
    this.toast('race.finish', 'great', { s: s.time.toFixed(1) });
    this.emit('finish', { p: s.player });
    this.emit('roundEnd', { i: s.player });
  }
  private next() {
    const s = this.s;
    if (this.local && s.player === 0) {
      if (!this.pass(1, 'handoff.same', false)) this.begin(1);
      return;
    }
    const f = this.finals;
    this.finish({
      scores: f.map((x) => Math.round(x.time * 10) / 10),
      stats: this.stats,
      statKey: 'race.stat',
      unit: 'unit.seconds',
      // higher is better in the record book, so the clock is turned around
      record: f.map((x) => Math.max(1, Math.round(10000 - x.time * 100))),
      tip: this.stats[0].wobbles ? 'race.tip' : 'race.tipGood',
      rank: (x, y) => Math.round(f[x].time * 100) - Math.round(f[y].time * 100),
    });
  }
}
