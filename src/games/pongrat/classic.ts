import { counts, FestSim, type Legs, legs, legStep, stride } from '../core/fest';
import { TAU } from '../core/rng';
import { type Btn, type MatchConfig, STEP } from '../core/types';

/**
 * Couples stand in a ring. One couple walks round the outside and taps another. Both couples run, opposite ways.
 * Where they meet they swap partners, then race for the empty place. First in stays; the others walk next.
 */
export const PONG = {
  ring: 2.5,
  lane: 3.15,
  couples: 3,
  /** ours */ need: 3,
  walk: 0.62,
  laps: 2.6,
  /** how long the swap takes: a quick press, or a slow fumble */ swap: [0.18, 0.75] as [number, number],
} as const;
const LAP = TAU * PONG.lane;
export interface Side {
  legs: Legs;
  /** metres run since the tap */ run: number;
  /** time left changing partners, or -1 before, -2 after */ swap: number;
  pressed: boolean;
  plan: number;
  /** how quick a computer pair feels this time */ form: number;
  home: boolean;
}
export interface PongState {
  phase: 'walk' | 'run' | 'over' | 'end';
  pt: number;
  /** who walks round this time */ tap: 0 | 1;
  /** where the walking couple is, measured from the place that will be empty */ a: number;
  side: [Side, Side];
  result: number;
  /** computer walkers choose which pass */ at: number;
  swaps: number;
}
const side = (): Side => ({ legs: legs(), run: 0, swap: -1, pressed: false, plan: 0, form: 1, home: false });
export class PongSim extends FestSim<PongState> {
  constructor(c: MatchConfig) {
    super(c);
    this.init();
  }
  protected blank() {
    return { won: 0, swaps: 0, early: 0 };
  }
  private go = 0;
  protected begin() {
    this.go = 0;
    this.hud.roundUnit = 'hud.round';
    this.hud.rounds = this.local ? 3 : 5;
    // on a shared device each person walks first in their own go
    this.round(this.hud.turn as 0 | 1, 0);
  }
  private tally = [0, 0];
  private round(tap: 0 | 1, swaps: number) {
    this.go++;
    if (this.go === 1) this.tally = [0, 0];
    this.hud.round = this.go;
    this.s = {
      phase: 'walk',
      pt: 0,
      tap,
      a: 1.1,
      side: [side(), side()],
      result: -1,
      at: TAU * (1 + Math.floor(this.bot() * 2)),
      swaps,
    };
    for (const i of [0, 1]) this.ctl(i, i === tap ? 'tap' : 'sprint', i === tap ? 'pong.walk' : 'pong.wait');
    this.emit('music', { flag: true });
  }
  /** The walkers are right behind the couple they can tap. */
  get close() {
    const a = this.s.a % TAU;
    return a > TAU - 0.3 || a < 0.34;
  }
  protected press(i: number, k: Btn) {
    const s = this.s,
      q = s.side[i as 0 | 1];
    if (!q) return;
    if (s.phase === 'walk') {
      if (i === s.tap && k === 'act') {
        if (this.close && s.a > 2) this.tapped();
        else this.note(i, 'pong.far', 'info');
      } else if (i !== s.tap && (k === 'left' || k === 'right') && q.legs.trip <= 0) {
        // running before the tap gives the walkers a head start
        q.legs.trip = 0.45;
        this.stats[i].early++;
        this.note(i, 'pong.early', 'bad');
        this.emit('slip', { p: i });
      }
      return;
    }
    if (s.phase !== 'run') return;
    if (k === 'act') this.change(i);
    else if (k === 'left' || k === 'right') this.foot(i, k);
  }
  private foot(i: number, k: 'left' | 'right') {
    const q = this.s.side[i as 0 | 1];
    if (q.swap >= 0 || q.home) return;
    if (stride(q.legs, k)) this.emit('step', { p: i });
    else this.emit('stumble', { p: i });
  }
  private change(i: number) {
    const q = this.s.side[i as 0 | 1];
    if (q.swap <= PONG.swap[0] || q.pressed) return;
    q.pressed = true;
    q.swap = PONG.swap[0];
    if (this.stats[i]) this.stats[i].swaps++;
    this.note(i, 'pong.swapped', 'great');
  }
  private tapped() {
    const s = this.s;
    s.phase = 'run';
    s.pt = 0;
    s.a = 0;
    for (const i of [0, 1] as const) {
      s.side[i].form = this.bot.range(0.7, 1.14);
      s.side[i].plan = i === s.tap ? 0.12 : this.bot.range(...this.skill.react) * 0.8;
      this.ctl(i, 'sprint', 'pong.run');
    }
    this.emit('touch', { p: s.tap });
    this.emit('drum', { v: 1 });
    this.emit('music', { flag: false });
  }
  protected step() {
    const s = this.s;
    if (s.phase === 'walk' && this.tick % 30 === 0) this.emit('beat', { i: Math.floor(this.tick / 30) });
    s.pt += STEP;
    s.side.forEach((q) => legStep(q.legs));
    if (s.phase === 'walk') {
      s.a += PONG.walk * STEP * 1.25;
      const last = TAU * PONG.laps;
      if ((!this.hand(s.tap) && s.a >= s.at) || (s.a > last && this.close)) this.tapped();
      else if (this.hand(s.tap)) this.ctl(s.tap, 'tap', this.close && s.a > 2 ? 'pong.now' : 'pong.walk');
      return;
    }
    if (s.phase === 'over') {
      if (s.pt > 2.3) this.next();
      return;
    }
    if (s.phase !== 'run') return;
    for (const i of [0, 1] as const) {
      const q = s.side[i];
      if (!this.hand(i)) {
        q.plan -= STEP;
        if (q.swap > PONG.swap[0] && q.plan < 0) this.change(i);
        else if (q.swap < 0 && q.plan < 0) {
          this.foot(i, this.bot() < this.skill.slip ? (q.legs.foot === 'left' ? 'right' : 'left') : q.legs.foot);
          q.plan = (q.form / this.skill.pace) * this.bot.range(0.88, 1.18);
        }
      }
      if (q.swap >= 0) {
        q.swap -= STEP;
        if (q.swap <= 0) {
          q.swap = -2;
          this.ctl(i, 'sprint', 'pong.home');
        }
      } else q.run += q.legs.v * STEP;
    }
    const [a, b] = s.side;
    // face to face on the far side: everyone takes a new partner
    if (a.swap === -1 && a.run + b.run >= LAP - 0.9) {
      s.swaps++;
      this.emit('swap');
      for (const i of [0, 1] as const) {
        s.side[i].swap = PONG.swap[1];
        s.side[i].legs.v *= 0.5;
        s.side[i].plan = this.bot.range(...this.skill.react) * 0.75;
        this.ctl(i, 'swap', 'pong.swap');
      }
    }
    const done = ([0, 1] as const).filter((i) => s.side[i].run >= LAP - 0.25);
    if (done.length) this.over(done.length > 1 ? (a.run >= b.run ? 0 : 1) : done[0]);
    else if (s.pt > 25) this.over(a.run >= b.run ? 0 : 1);
  }
  private over(w: 0 | 1) {
    const s = this.s;
    s.phase = 'over';
    s.pt = 0;
    s.result = w;
    s.side[w].home = true;
    this.tally[w]++;
    if (counts(this, w)) {
      this.stats[w].won++;
      this.award(`go${this.hud.turn}-${this.go}`, w, 1);
    }
    this.all('none', null);
    for (const i of [0, 1]) this.note(i, i === w ? 'pong.in' : 'pong.left', i === w ? 'great' : 'info');
    this.emit('win', { p: w });
    this.emit('roundEnd');
  }
  private next() {
    const s = this.s;
    if (this.local ? this.go < 3 : Math.max(...this.tally) < PONG.need) {
      // whoever was left without a place walks round next
      this.round((1 - s.result) as 0 | 1, s.swaps);
      return;
    }
    if (this.another()) return;
    this.finish({
      scores: this.hud.scores,
      stats: this.stats,
      statKey: 'pong.stat',
      unit: 'unit.points',
      record: [...this.hud.scores],
      tip: 'pong.tip',
      rank: (x, y) => this.hud.scores[y] - this.hud.scores[x] || this.stats[y].swaps - this.stats[x].swaps,
    });
  }
}
