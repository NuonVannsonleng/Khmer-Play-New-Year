import type { CopyKey } from '@/i18n/en';
import { counts, FestSim, type Legs, legs, legStep, stride } from '../core/fest';
import { clamp, TAU, wrapAngle } from '../core/rng';
import { type Btn, type Difficulty, type MatchConfig, type Meter, type Scheme, STEP } from '../core/types';

/**
 * Everybody sits in a ring, and one person walks round the outside with a twisted scarf. They leave it behind
 * anybody, anywhere. Whoever finds it behind them jumps up, chases the walker round the ring and beats them with
 * it, in fun, until the walker is sitting in the empty seat. The one who had to get up walks next.
 */
export const LEAK = {
  /** people in the game when few play */ bodies: 10,
  /** metres of ring for each seat */ room: 1.3,
  outside: 0.82,
  walk: 1.95,
  near: 0.75,
  start: 1.2,
  /** the empty hand shows once the walker is this many metres past */ blind: 1.9,
  /** reach of the scarf, and seconds between two blows */ reach: 1.15,
  beat: 0.55,
  getUp: 0.42,
  /** looking behind you for nothing */ lock: 2.2,
  /** everyone keeps running at least this fast */ jog: 1.7,
  clean: 3,
  most: 3,
  time: [110, 65, 130],
} as const;
/** how soon a computer friend feels it, and how often they never do */
const FEEL: Record<Difficulty, { t: [number, number]; asleep: number }> = {
  easy: { t: [2.6, 6], asleep: 0.3 },
  normal: { t: [1.3, 4.6], asleep: 0.14 },
  hard: { t: [0.9, 3.2], asleep: 0.05 },
};
export interface LeakRing {
  phase: 'walk' | 'chase' | 'rest' | 'end';
  pt: number;
  /** who sits in each seat, -1 when it is empty */ seat: number[];
  walker: number;
  /** the walker's angle, which keeps growing */ a: number;
  walked: number;
  /** seat beside the walker, or -1 */ beside: number;
  /** the scarf on the ground: behind which seat, where, for how long */
  cloth: { seat: number; a: number; t: number } | null;
  chaser: number;
  /** the chaser's angle */ c: number;
  v: number;
  u: number;
  legs: Legs[];
  plan: number[];
  hits: number;
  /** seconds since the last blow */ since: number;
  /** nobody can look behind them all the time */ lock: number[];
  result: '' | 'clean' | 'beaten' | 'asleep';
  /** computer walker: which seat, after how many metres */ want: number;
  after: number;
  /** computer sitter: when they feel it */ feel: number;
}
export class LeakRingSim extends FestSim<LeakRing> {
  readonly bodies: number;
  readonly places: number;
  readonly ring: number;
  private role: string[] = [];
  /** when each person last walked or chased */ private seen: number[] = [];
  constructor(c: MatchConfig) {
    super(c);
    this.bodies = Math.max(LEAK.bodies, c.players.length);
    this.places = this.bodies - 1;
    this.ring = Math.max(1.95, (this.places * LEAK.room) / TAU);
    this.init();
  }
  get lane() {
    return this.ring + LEAK.outside;
  }
  get lap() {
    return TAU * this.lane;
  }
  angle(seat: number) {
    return (seat / this.places) * TAU;
  }
  /** This person could see that the walker's hand is empty. */
  get empty() {
    const c = this.s.cloth;
    return !!c && (this.s.a - c.a) * this.lane > LEAK.blind;
  }
  protected blank() {
    return { clean: 0, hits: 0, asleep: 0, early: 0 };
  }
  protected begin(player: number) {
    const n = this.cfg.players.length;
    this.hud.roundUnit = 'match.time';
    this.hud.rounds = 1;
    // friends who play are spread round the ring; whoever begins walks
    const order = Array.from({ length: this.bodies }, (_, i) => i).filter((i) => i !== player),
      step = [5, 4, 3, 2].find((k) => this.places % k && (k !== 4 || this.places % 2))!,
      seat = Array<number>(this.places).fill(-1);
    order.forEach((who, i) => (seat[(i * step + 2) % this.places] = who));
    this.role = [];
    this.seen = Array<number>(n).fill(0);
    this.s = {
      phase: 'walk',
      pt: 0,
      seat,
      walker: player,
      a: 0,
      walked: 0,
      beside: -1,
      cloth: null,
      chaser: -1,
      c: 0,
      v: 0,
      u: 0,
      legs: Array.from({ length: this.bodies }, legs),
      plan: Array<number>(this.bodies).fill(0),
      hits: 0,
      since: 9,
      lock: Array<number>(this.bodies).fill(0),
      result: '',
      want: -1,
      after: 0,
      feel: -1,
    };
    this.walk(player, 0);
  }
  private walk(who: number, a: number) {
    const s = this.s;
    Object.assign(s, {
      phase: 'walk',
      pt: 0,
      walker: who,
      a,
      walked: 0,
      beside: -1,
      cloth: null,
      chaser: -1,
      hits: 0,
      since: 9,
      result: '',
      want: -1,
      feel: -1,
      v: 0,
      u: 0,
      after: this.bot.range(2, this.lap * 0.55),
    });
    if (who < this.seen.length) this.seen[who] = this.t;
    this.emit('music', { flag: true });
    this.cues();
  }
  private time() {
    return LEAK.time[this.live ? 2 : this.local ? 1 : 0];
  }
  protected press(i: number, k: Btn) {
    const s = this.s;
    if (s.phase === 'walk') {
      if (k !== 'act') return;
      if (i !== s.walker) this.check(i);
      else if (s.cloth) return;
      else if (s.beside >= 0) this.drop(s.beside);
      else this.note(i, 'leak.closer', 'info');
    } else if (s.phase === 'chase' && (i === s.walker || i === s.chaser) && (k === 'left' || k === 'right'))
      this.emit(stride(s.legs[i], k) ? 'step' : 'stumble', { p: i });
  }
  private drop(seat: number) {
    const s = this.s,
      who = s.seat[seat],
      f = FEEL[this.cfg.difficulty];
    // the scarf lies exactly behind them, a whole number of rounds from where they sit
    s.cloth = { seat, a: s.a + wrapAngle(this.angle(seat) - s.a), t: 0 };
    s.beside = -1;
    s.feel = this.bot() < f.asleep ? 99 : this.bot.range(...f.t);
    if (who < this.seen.length) this.seen[who] = this.t;
    this.note(s.walker, 'leak.dropped', 'good');
    this.emit('hiddenDrop', { p: s.walker, i: seat });
    this.cues();
  }
  /** A hand feels the ground behind: is it there? */
  private check(i: number) {
    const s = this.s,
      seat = s.seat.indexOf(i);
    if (seat < 0 || s.lock[i] > 0) return;
    if (s.cloth?.seat !== seat) {
      s.lock[i] = LEAK.lock;
      if (this.stats[i]) this.stats[i].early++;
      this.note(i, 'leak.r.nothing', 'info');
      this.emit('warn', { i: seat, p: i });
      this.cues();
      return;
    }
    s.phase = 'chase';
    s.pt = 0;
    s.seat[seat] = -1;
    s.chaser = i;
    s.c = s.cloth.a;
    s.hits = 0;
    s.since = 0;
    s.v = LEAK.walk;
    s.u = 0;
    for (const p of [s.walker, i]) {
      s.legs[p] = legs();
      s.plan[p] = this.bot.range(...this.skill.react) * 0.7;
    }
    s.legs[s.walker].v = LEAK.walk;
    this.emit('notice', { p: i, i: seat });
    this.emit('drum', { v: 1 });
    this.emit('music', { flag: false });
    this.cues();
  }
  /** Computer walkers like people best, above all those who have sat longest. */
  private choose() {
    const s = this.s,
      n = this.cfg.players.length,
      all = s.seat.map((p) => (p < n ? 1.6 + (this.hand(p) ? 0.5 : 0.25) * Math.min(18, this.t - this.seen[p]) : 1.6));
    let x = this.bot() * all.reduce((a, b) => a + b, 0);
    for (let k = 0; k < all.length; k++) if ((x -= all[k]) <= 0) return k;
    return 0;
  }
  protected step() {
    const s = this.s;
    s.pt += STEP;
    s.since += STEP;
    this.played += STEP;
    s.legs.forEach(legStep);
    s.lock.forEach((v, i) => {
      if (v <= 0) return;
      s.lock[i] = v - STEP;
      if (s.lock[i] <= 0) this.cues();
    });
    const left = this.time() - this.played;
    this.hud.time = Math.max(0, left);
    if (s.phase === 'walk') {
      if (this.tick % 30 === 0) this.emit('beat', { i: Math.floor(this.tick / 30) });
      if (left <= 0 && !s.cloth) return this.close();
      this.walking();
    } else if (s.phase === 'chase') this.chasing();
    else if (s.phase === 'rest' && s.pt > 2.2) {
      if (left <= 0) return this.close();
      const next = s.chaser;
      this.walk(next, s.a);
    }
  }
  private played = 0;
  private walking() {
    const s = this.s,
      d = LEAK.walk * STEP;
    s.a += d / this.lane;
    s.walked += d;
    if (s.cloth) {
      s.cloth.t += STEP;
      const who = s.seat[s.cloth.seat];
      if (!this.hand(who) && s.cloth.t > s.feel) return this.check(who);
      // all the way round, and they still sleep
      if (s.a >= s.cloth.a + TAU - 0.3 / this.lane) this.asleep();
      return;
    }
    let best = -1,
      near: number = LEAK.near;
    for (let k = 0; k < this.places; k++) {
      const x = Math.abs(wrapAngle(this.angle(k) - s.a)) * this.lane;
      if (x < near) {
        near = x;
        best = k;
      }
    }
    const now = s.walked > LEAK.start ? best : -1;
    if (now !== s.beside) {
      s.beside = now;
      this.cues();
    }
    if (now < 0) return;
    if (this.hand(s.walker)) {
      if (s.walked > this.lap * 1.3) this.drop(now);
      return;
    }
    if (s.want < 0 && s.walked > s.after) s.want = this.choose();
    if ((now === s.want && near < 0.15) || s.walked > this.lap * 1.8) this.drop(now);
  }
  /** Nobody felt it: the walker picks the scarf up again and wakes them with it. */
  private asleep() {
    const s = this.s,
      c = s.cloth!;
    s.chaser = s.seat[c.seat];
    s.seat[c.seat] = -1;
    s.c = c.a;
    if (s.walker < this.cfg.players.length) this.stats[s.walker].asleep++;
    this.emit('reclaim', { p: s.walker, i: c.seat });
    this.settle('asleep');
  }
  private chasing() {
    const s = this.s,
      end = s.cloth!.a + TAU,
      r = this.lane;
    for (const p of [s.walker, s.chaser]) {
      if (this.hand(p)) continue;
      s.plan[p] -= STEP;
      if (s.plan[p] >= 0) continue;
      const f = s.legs[p].foot,
        ok = stride(s.legs[p], this.bot() < this.skill.slip ? (f === 'left' ? 'right' : 'left') : f);
      this.emit(ok ? 'step' : 'stumble', { p });
      s.plan[p] = this.bot.range(0.82, 1.2) / this.skill.pace;
    }
    s.v = Math.max(LEAK.jog, s.legs[s.walker].v);
    s.a = Math.min(end, s.a + (s.v * STEP) / r);
    if (s.pt > LEAK.getUp) {
      // with the scarf in the hand there is always a little more wind in the legs
      s.u = Math.max(LEAK.jog, s.legs[s.chaser].v * 1.12);
      s.c = Math.min(s.a - 0.55 / r, s.c + (s.u * STEP) / r);
    }
    const gap = (s.a - s.c) * r;
    if (gap < LEAK.reach && s.pt > LEAK.getUp && s.since > LEAK.beat) {
      s.since = 0;
      s.hits++;
      this.emit('beaten', { p: s.chaser, i: s.hits, v: 0.8 });
      if (s.hits <= LEAK.most && s.chaser < this.cfg.players.length) {
        this.stats[s.chaser].hits++;
        if (counts(this, s.chaser)) this.award(`b${this.hud.turn}-${this.tick}`, s.chaser, 1);
      }
      this.note(s.chaser, 'leak.r.hit', 'great', { n: s.hits });
      this.note(s.walker, 'leak.r.ouch', 'bad', { n: s.hits });
    }
    for (const p of [s.walker, s.chaser])
      this.meter(p, [{ k: 'leak.home', v: clamp((s.a - s.cloth!.a) / TAU, 0, 1), tone: p === s.walker ? 'good' : 'bad' }]);
    if (s.a >= end - 0.06 / r) this.settle(s.hits ? 'beaten' : 'clean');
  }
  private meter(i: number, meters: Meter[]) {
    if (!this.live) {
      if (i === this.hud.turn) this.hud.meters = meters;
    } else if (this.seats[i]) this.seats[i].meters = meters;
  }
  /** The walker sits down in the empty place. Whoever stands walks next. */
  private settle(r: 'clean' | 'beaten' | 'asleep') {
    const s = this.s,
      w = s.walker;
    s.phase = 'rest';
    s.pt = 0;
    s.result = r;
    s.seat[s.cloth!.seat] = w;
    const pts = r === 'beaten' ? (s.hits < LEAK.most ? 1 : 0) : LEAK.clean;
    if (w < this.cfg.players.length) {
      if (r === 'clean') this.stats[w].clean++;
      if (pts && counts(this, w)) this.award(`w${this.hud.turn}-${this.tick}`, w, pts);
    }
    this.note(
      w,
      r === 'asleep' ? 'leak.r.asleep' : r === 'clean' ? 'leak.r.clean' : 'leak.r.beaten',
      pts > 1 ? 'great' : 'info',
      {
        n: s.hits,
      },
    );
    this.note(s.chaser, r === 'asleep' ? 'leak.r.slept' : 'leak.r.next', r === 'asleep' ? 'bad' : 'info');
    if (r !== 'asleep') this.emit('seat', { p: w, i: s.cloth!.seat });
    for (const p of [w, s.chaser]) this.meter(p, []);
    this.cues();
  }
  private cues() {
    const s = this.s;
    this.cfg.players.forEach((_, i) => {
      let sc: Scheme = 'none',
        k: CopyKey = 'leak.r.cheer';
      if (s.phase === 'walk') {
        if (i === s.walker) {
          sc = s.cloth ? 'none' : 'drop';
          k = s.cloth ? 'leak.r.on' : s.beside >= 0 ? 'leak.r.now' : 'leak.c.hide';
        } else {
          sc = s.lock[i] > 0 ? 'none' : 'check';
          k = 'leak.c.sit';
        }
      } else if (s.phase === 'chase') {
        if (i === s.walker || i === s.chaser) sc = 'sprint';
        if (sc !== 'none') k = i === s.walker ? 'leak.run' : 'leak.c.chase';
      } else if (i === s.chaser) k = 'leak.r.next';
      if (this.role[i] === sc + k) return;
      this.role[i] = sc + k;
      this.ctl(i, sc, k);
    });
  }
  protected override open(player: number) {
    this.played = 0;
    super.open(player);
  }
  private close() {
    this.emit('roundEnd', { i: this.hud.turn });
    if (this.another()) return;
    this.s.phase = 'end';
    this.hud.time = null;
    this.finish({
      scores: this.hud.scores,
      stats: this.stats,
      statKey: 'leak.c.stat',
      unit: 'unit.points',
      record: [...this.hud.scores],
      tip: this.stats[0].hits < 2 ? 'leak.c.tipSit' : this.stats[0].clean ? 'leak.tipGood' : 'leak.r.tipRun',
      rank: (x, y) => this.hud.scores[y] - this.hud.scores[x] || this.stats[y].hits - this.stats[x].hits,
    });
  }
}
