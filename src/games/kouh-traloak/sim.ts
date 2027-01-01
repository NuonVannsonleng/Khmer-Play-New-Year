import { BaseSim } from '../core/base';
import { type Cmd, type Handoff, type MatchConfig, STEP } from '../core/types';
import {
  type Chart,
  type Grade,
  type Note,
  type Played,
  RULES as R,
  botPlays,
  clapChart,
  classicChart,
  gradeOf,
  multiplier,
  raceChart,
} from './rules';

export interface Track {
  score: number;
  streak: number;
  best: number;
  perfect: number;
  good: number;
  miss: number;
  hits: number;
  lastT: number;
  lastLane: 0 | 1;
  lastGrade: Grade;
  steps: number;
}
export interface KouhState {
  time: number;
  player: number;
  chart: Chart;
  judged: Map<number, Grade>;
  me: Track;
  rival: Track;
  rivalIndex: number | null;
  over: boolean;
  claps: boolean;
  nextPos: number;
  lastErr: number;
}
const track = (): Track => ({
  score: 0,
  streak: 0,
  best: 0,
  perfect: 0,
  good: 0,
  miss: 0,
  hits: 0,
  lastT: -9,
  lastLane: 1,
  lastGrade: 'perfect',
  steps: 0,
});
const acc = (t: Track) => {
  const n = t.perfect + t.good + t.miss;
  return n ? (t.perfect + t.good * 0.6) / n : 0;
};

export class KouhSim extends BaseSim<KouhState> {
  private s!: KouhState;
  private rival: Played[] = [];
  private ri = 0;
  private log: Played[] = [];
  private cursor = 0;
  private auto: Played[] = [];
  private ai = 0;
  private finals: Track[] = [];
  private overT = 0;
  private early = 0;
  private late = 0;
  constructor(c: MatchConfig) {
    super(c);
    this.init();
  }
  snapshot() {
    return this.s;
  }
  get claps() {
    return this.cfg.variant === 'claps' || this.classic;
  }
  get classic() {
    return this.cfg.variant === 'classic';
  }
  protected init() {
    this.finals = [];
    this.hud.rounds = this.local ? 2 : 1;
    this.hud.roundUnit = 'hud.turn';
    this.early = this.late = 0;
    this.begin(0);
  }
  private begin(p: number) {
    const chart = this.classic
      ? classicChart(this.cfg.difficulty)
      : this.claps
        ? clapChart(this.cfg.difficulty)
        : raceChart(this.cfg.seed, this.cfg.difficulty);
    this.rival =
      p === 0 ? (this.cfg.players[1] && this.isBot(1) ? botPlays(this.cfg.seed, this.cfg.difficulty, chart) : []) : this.log;
    this.auto = this.isBot(p) ? botPlays(this.cfg.seed + 5, 'hard', chart) : [];
    this.log = [];
    this.ri = this.ai = this.cursor = 0;
    this.overT = 0;
    this.s = {
      time: 0,
      player: p,
      chart,
      judged: new Map(),
      me: track(),
      rival: track(),
      rivalIndex: this.rival.length ? 1 - p : null,
      over: false,
      claps: this.claps,
      nextPos: 0,
      lastErr: 0,
    };
    Object.assign(this.hud, {
      turn: p,
      round: p + 1,
      scheme: this.claps ? 'clap' : 'beats',
      enabled: !this.isBot(p),
      practice: true,
      time: null,
    });
    this.say(this.claps ? 'kouh.clapIntro' : 'kouh.countIn');
    this.emit('chart');
  }
  protected onReady(h: Handoff) {
    this.begin(h.to);
  }
  protected onInput(p: number, c: Cmd) {
    if (p !== this.s.player || this.isBot(p) || this.s.over || c.t !== 'down') return;
    if (this.claps) {
      if (c.k !== 'alt') this.hit(0, c.ago ?? 0);
    } else if (c.k === 'left' || c.k === 'right') this.hit(c.k === 'left' ? 0 : 1, c.ago ?? 0);
  }
  private hit(lane: 0 | 1, ago: number) {
    const s = this.s,
      t = s.time - Math.max(-0.2, Math.min(0.35, ago)),
      wide = this.cfg.assist ? 0.05 : 0;
    let n: Note | null = null;
    for (let i = this.cursor; i < s.chart.notes.length; i++) {
      const k = s.chart.notes[i];
      if (k.t > t + 0.3) break;
      if (k.lane !== lane || s.judged.has(k.id)) continue;
      if (!n || Math.abs(k.t - t) < Math.abs(n.t - t)) n = k;
    }
    const g = n ? gradeOf(t - n.t, wide) : 'miss';
    if (!n || g === 'miss') {
      if (t > s.chart.notes[R.count].t - 0.3) {
        s.me.streak = 0;
        this.say(n && t < n.t ? 'kouh.early' : 'kouh.offbeat');
      }
      this.emit('stray', { i: lane });
      return;
    }
    s.lastErr = t - n.t;
    if (!n.practice && g === 'good') {
      if (t < n.t) this.early++;
      else this.late++;
    }
    this.judge(n, g, s.time);
  }
  /** One verdict per note, kept in a map, so a beat can never be farmed. */
  private judge(n: Note, g: Grade, at: number) {
    const s = this.s;
    if (s.judged.has(n.id)) return;
    s.judged.set(n.id, g);
    this.log.push({ id: n.id, grade: g, t: at });
    this.tally(s.me, n, g, at);
    if (!n.practice) {
      const pts = this.pay(s.me, g);
      if (this.classic) this.accuracy();
      else if (pts) this.hud.scores = this.hud.scores.map((v, i) => (i === s.player ? v + pts : v));
      this.say(
        g === 'perfect' ? 'kouh.perfect' : g === 'good' ? (s.lastErr < 0 ? 'kouh.goodEarly' : 'kouh.goodLate') : 'kouh.miss',
      );
    }
    this.emit(g === 'miss' ? 'wobble' : 'knock', {
      p: s.player,
      i: this.claps ? n.pos : n.lane,
      v: g === 'perfect' ? 1 : 0.7,
      flag: !n.practice,
    });
    if (
      g !== 'miss' &&
      !n.practice &&
      !this.classic &&
      s.me.streak > 0 &&
      s.me.streak % R.multEvery === 0 &&
      s.me.streak <= R.multEvery * (R.multMax - 1)
    ) {
      this.toast('kouh.mult', 'great', { x: multiplier(s.me.streak) });
      this.emit('mult', { v: multiplier(s.me.streak) });
    }
  }
  private accuracy() {
    const s = this.s,
      pc = (t: Track) => Math.round(acc(t) * 100);
    this.hud.scores = this.hud.scores.map((v, i) => (i === s.player ? pc(s.me) : i === 1 && !this.local ? pc(s.rival) : v));
  }
  private tally(T: Track, n: Note, g: Grade, at: number) {
    T.lastT = at;
    T.lastLane = n.lane;
    T.lastGrade = g;
    T.steps++;
    if (g !== 'miss') T.hits += n.practice ? 0 : g === 'perfect' ? 1 : 0.85;
    if (n.practice) return;
    T[g]++;
  }
  private pay(T: Track, g: Grade) {
    if (g === 'miss') {
      T.streak = 0;
      return 0;
    }
    T.streak++;
    T.best = Math.max(T.best, T.streak);
    const p = R.pts[g] * multiplier(T.streak - 1);
    T.score += p;
    return p;
  }
  protected step() {
    const s = this.s;
    if (s.over) {
      this.overT += STEP;
      if (this.overT > 2.4) this.next();
      return;
    }
    s.time += STEP;
    const N = s.chart.notes,
      good = R.good + (this.cfg.assist ? 0.05 : 0);
    while (this.ai < this.auto.length && this.auto[this.ai].t <= s.time) {
      const p = this.auto[this.ai++];
      if (p.grade !== 'miss') this.judge(N[p.id], p.grade, s.time);
    }
    while (this.cursor < N.length && (s.judged.has(N[this.cursor].id) || N[this.cursor].t + good < s.time)) {
      const n = N[this.cursor++];
      if (!s.judged.has(n.id)) this.judge(n, 'miss', s.time);
    }
    while (this.ri < this.rival.length && this.rival[this.ri].t <= s.time) {
      const p = this.rival[this.ri++],
        n = N[p.id];
      this.tally(s.rival, n, p.grade, s.time);
      if (!n.practice) {
        const pts = this.pay(s.rival, p.grade);
        if (this.classic) this.accuracy();
        else if (pts && this.isBot(1) && s.player === 0) this.hud.scores = [this.hud.scores[0], this.hud.scores[1] + pts];
      }
      if (p.grade !== 'miss') this.emit('rivalKnock', { i: n.lane });
    }
    const nx = N.find((n) => !s.judged.has(n.id));
    s.nextPos = nx?.pos ?? 0;
    this.hud.practice = !!nx?.practice;
    this.hud.time = Math.max(0, s.chart.end - s.time);
    if (!this.classic)
      this.hud.meters = [
        {
          k: 'kouh.streak',
          v: multiplier(s.me.streak) >= R.multMax ? 1 : (s.me.streak % R.multEvery) / R.multEvery,
          tone: 'great',
        },
      ];
    if (!this.classic) this.hud.extra = { mult: multiplier(s.me.streak), acc: Math.round(acc(s.me) * 100) };
    if (s.rivalIndex !== null && this.local)
      this.hud.target = { who: s.rivalIndex, score: this.classic ? Math.round(acc(s.rival) * 100) : s.rival.score, live: true };
    if (s.time >= s.chart.end) {
      s.over = true;
      this.hud.enabled = false;
      this.finals[s.player] = s.me;
      this.toast('kouh.finish', 'great', { a: Math.round(acc(s.me) * 100) });
      this.say(null);
      this.emit('finish', { p: s.player });
      this.emit('roundEnd', { i: s.player });
    }
  }
  private next() {
    const s = this.s;
    if (this.local && s.player === 0) {
      this.hud.target = null;
      if (!this.pass(1, 'handoff.same', false)) this.begin(1);
      return;
    }
    if (!this.local) this.finals[1] = s.rival;
    const f = this.finals,
      a = f[0],
      tip =
        acc(a) > 0.92
          ? 'kouh.tipGood'
          : this.early > this.late * 1.4
            ? 'kouh.tipEarly'
            : this.late > this.early * 1.4
              ? 'kouh.tipLate'
              : 'kouh.tipStreak';
    this.finish({
      scores: f.map((x) => (this.classic ? Math.round(acc(x) * 100) : x.score)),
      stats: f.map((x) => ({
        accuracy: Math.round(acc(x) * 100),
        perfect: x.perfect,
        good: x.good,
        miss: x.miss,
        streak: x.best,
      })),
      statKey: this.classic ? 'kouh.c.stat' : 'kouh.stat',
      unit: this.classic ? 'unit.percent' : 'unit.points',
      record: f.map((x) => (this.classic ? Math.round(acc(x) * 100) : x.score)),
      tip,
      rank: (x, y) => (this.classic ? 0 : f[y].score - f[x].score) || acc(f[y]) - acc(f[x]),
    });
  }
}
