import { counts, FestSim } from '../core/fest';
import { clamp } from '../core/rng';
import { type Btn, type MatchConfig, STEP } from '../core/types';

/** Both legs in a rice sack. Hop to the line. Whoever falls is out of the race; first across without falling wins. */
export const LOUT = {
  racers: 4,
  length: 13,
  air: 0.4,
  /** best moment to hop again after landing */ sweet: 0.13,
  hop: [0.48, 0.92] as [number, number],
  /** ours */ heats: 3,
  points: [3, 2, 1, 0],
  right: 1.75,
} as const;
export interface Racer {
  x: number;
  from: number;
  to: number;
  /** seconds in the air, or -1 on the ground */ air: number;
  ground: number;
  /** leaning: past 1 either way is a fall */ lean: number;
  drift: number;
  fell: boolean;
  place: number;
  time: number;
  plan: number;
  hops: number;
}
export interface LoutState {
  phase: 'ready' | 'run' | 'over';
  pt: number;
  heat: number;
  r: Racer[];
  done: number;
}
export class LoutSim extends FestSim<LoutState> {
  readonly racers: number;
  constructor(c: MatchConfig) {
    super(c);
    this.racers = Math.max(LOUT.racers, c.players.length);
    this.init();
  }
  protected blank() {
    return { falls: 0, firsts: 0, hops: 0 };
  }
  private clock: number[] = [];
  protected begin() {
    if (!this.hud.turn) this.clock = this.cfg.players.map(() => 0);
    this.hud.roundUnit = 'hud.heat';
    this.hud.rounds = this.local ? 2 : LOUT.heats;
    this.heat(1);
  }
  private heat(n: number) {
    this.s = {
      phase: 'ready',
      pt: 0,
      heat: n,
      done: 0,
      r: Array.from({ length: this.racers }, () => ({
        x: 0,
        from: 0,
        to: 0,
        air: -1,
        ground: 9,
        lean: 0,
        drift: 0,
        fell: false,
        place: 0,
        time: 0,
        plan: this.bot.range(...this.skill.react),
        hops: 0,
      })),
    };
    this.hud.round = n;
    this.all('hop', 'lout.ready');
    this.emit('brace');
  }
  protected press(i: number, k: Btn) {
    if (k === 'act' && this.s.phase === 'run') this.hop(i);
  }
  private hop(i: number) {
    const r = this.s.r[i];
    if (r.fell || r.place) return;
    if (r.air >= 0) {
      // kicking about inside the sack in mid-air only makes you wobble
      if (r.air < LOUT.air - 0.08) r.drift += (r.lean < 0 ? -1 : 1) * 0.22;
      return;
    }
    const q = clamp(1 - Math.abs(r.ground - LOUT.sweet) / 0.42, 0, 1),
      n = LOUT.hop[0] + (LOUT.hop[1] - LOUT.hop[0]) * q,
      push =
        (0.62 + 0.44 * q + 0.02 * Math.min(20, r.hops)) *
        this.env.range(0.55, 1.15) *
        (this.cfg.assist && this.hand(i) ? 0.6 : 1);
    r.air = 0;
    r.from = r.x;
    r.to = r.x + n;
    r.hops++;
    r.drift = clamp(r.drift * 0.4 + this.env.sign() * push, -1.5, 1.5);
    if (this.stats[i] && counts(this, i)) this.stats[i].hops++;
    this.emit('jump', { p: i, v: q });
  }
  protected step() {
    const s = this.s;
    s.pt += STEP;
    if (s.phase === 'ready') {
      if (s.pt > 1.3) {
        s.phase = 'run';
        s.pt = 0;
        this.emit('call');
        this.emit('drum', { v: 1 });
        this.all('hop', 'lout.go');
      }
      return;
    }
    if (s.phase === 'over') {
      if (s.pt > 2.2) this.next();
      return;
    }
    for (const [i, r] of s.r.entries()) {
      if (r.fell || r.place) continue;
      const me = this.hand(i);
      let fix = me ? this.dir(i)[0] : 0;
      if (!me) {
        // computer friends lean back too, each a little late
        const k = Math.abs(r.lean) > 0.24 - 0.1 * this.skill.aim ? -Math.sign(r.lean) : 0;
        fix = k * (0.45 + 0.5 * this.skill.aim);
        if (r.air < 0 && r.ground > r.plan && Math.abs(r.lean) < 0.62) {
          this.hop(i);
          r.plan = LOUT.sweet + this.bot.range(-0.03, 0.44 - 0.34 * this.skill.aim);
        }
      }
      r.drift += fix * LOUT.right * 2.1 * STEP - r.drift * 1.5 * STEP;
      r.lean += (r.drift + fix * 0.55 + r.lean * 0.55) * STEP;
      if (r.air >= 0) {
        r.air += STEP;
        r.x = r.from + (r.to - r.from) * clamp(r.air / LOUT.air, 0, 1);
        if (r.air >= LOUT.air) {
          r.air = -1;
          r.ground = 0;
          r.x = r.to;
          this.emit('land', { p: i });
        }
      } else r.ground += STEP;
      if (Math.abs(r.lean) >= 1) {
        r.fell = true;
        r.lean = Math.sign(r.lean);
        r.time = s.pt;
        if (r.air >= 0) r.x = r.from + (r.to - r.from) * clamp(r.air / LOUT.air, 0, 1);
        r.air = -1;
        if (this.stats[i] && counts(this, i)) this.stats[i].falls++;
        this.ctl(i, 'none', 'lout.fallen');
        this.note(i, 'lout.fell', 'bad');
        this.emit('fall', { p: i });
      } else if (r.x >= LOUT.length) {
        r.place = ++s.done;
        r.time = s.pt;
        this.ctl(i, 'none', 'lout.home');
        this.note(i, r.place === 1 ? 'lout.first' : 'lout.over', r.place === 1 ? 'great' : 'good', { n: r.place });
        this.emit('finish', { p: i, v: r.place });
      } else if (me) this.ctl(i, 'hop', Math.abs(r.lean) > 0.5 ? (r.lean > 0 ? 'lout.left' : 'lout.right') : 'lout.go');
    }
    const people = this.hands,
      wait = people.length ? people : s.r.map((_, i) => i);
    if (wait.every((i) => s.r[i].fell || s.r[i].place) || s.pt > 45) this.over();
  }
  private over() {
    const s = this.s;
    // the ones still hopping are ranked where they are, fallen friends come last
    const rest = s.r.map((r, i) => ({ r, i })).filter((q) => !q.r.place && !q.r.fell);
    rest.sort((a, b) => b.r.x - a.r.x || a.i - b.i).forEach((q) => (q.r.place = ++s.done));
    s.phase = 'over';
    s.pt = 0;
    this.all('none', null);
    this.cfg.players.forEach((_, i) => {
      if (!counts(this, i)) return;
      const r = s.r[i],
        n = r.place ? (LOUT.points[r.place - 1] ?? 0) || (this.racers > LOUT.racers ? 1 : 0) : 0;
      if (r.place === 1) this.stats[i].firsts++;
      this.clock[i] += r.place ? r.time || 45 : 90;
      if (n) this.award(`heat${this.hud.turn}-${s.heat}-${i}`, i, n);
    });
    const w = s.r.findIndex((r) => r.place === 1);
    this.emit('win', { p: w });
    this.emit('roundEnd');
  }
  private next() {
    const s = this.s;
    if (s.heat < (this.local ? 2 : LOUT.heats)) return this.heat(s.heat + 1);
    if (this.another()) return;
    this.finish({
      scores: this.hud.scores,
      stats: this.stats,
      statKey: 'lout.stat',
      unit: 'unit.points',
      record: [...this.hud.scores],
      tip: 'lout.tip',
      rank: (a, b) => this.hud.scores[b] - this.hud.scores[a] || this.clock[a] - this.clock[b],
    });
  }
}
