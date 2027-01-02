import { hypot } from '../core/dmath';
import { counts, FestSim } from '../core/fest';
import { clamp } from '../core/rng';
import type { CopyKey } from '@/i18n/en';
import { type Btn, type Hud, type MatchConfig, type Params, STEP } from '../core/types';

/**
 * Two teams with the same numbers, a leafy branch in the middle. The leader calls a number and those two run out.
 * Grab the leaves and get home untouched. When both only circle, the leader calls somebody else.
 */
export const SLOEK = {
  home: 5,
  side: 2.5,
  run: 3.7,
  laden: 3.35,
  accel: 17,
  reach: 0.72,
  touch: 0.56,
  /** pressing while chasing stretches your arm */ lunge: 0.95,
  /** ours */ need: 3,
  stall: 13,
  /** calls in a row without a result before the game ends */ quiet: 4,
} as const;
export interface Runner {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  bend: number;
  lunge: number;
  tired: number;
  plan: number;
  nerve: number;
  ang: number;
}
export interface SloekState {
  phase: 'call' | 'go' | 'over';
  pt: number;
  /** 0 to 3, the place the runners stand at this time */ number: number;
  r: [Runner, Runner];
  /** who carries the branch */ holder: number;
  leaf: { x: number; z: number };
  result: number;
  touched: boolean;
  calls: number;
  /** the person running on each side, or -1 for a friend */ who: [number, number];
}
const sgn = (i: number) => (i ? 1 : -1);
export class SloekSim extends FestSim<SloekState> {
  constructor(c: MatchConfig) {
    super(c);
    this.init();
  }
  protected blank() {
    return { home: 0, touches: 0, grabs: 0 };
  }
  private tally = [0, 0];
  private quiet = 0;
  private order: number[] = [];
  /** how many stand in each line */
  get line() {
    return this.big ? Math.max(4, this.members(0).length, this.members(1).length) : 4;
  }
  /** numbers that somebody answers to */
  private get numbers() {
    return this.big ? Math.max(this.members(0).length, this.members(1).length) : 4;
  }
  /** in teams everybody runs at least once */
  private get calls() {
    return Math.max(5, this.numbers);
  }
  protected begin() {
    this.tally = [0, 0];
    this.quiet = 0;
    this.order = Array.from({ length: this.numbers }, (_, i) => i);
    for (let i = this.order.length - 1; i > 0; i--) {
      const j = this.env.int(i + 1);
      [this.order[i], this.order[j]] = [this.order[j], this.order[i]];
    }
    this.hud.roundUnit = this.local || this.big ? 'hud.call' : 'hud.toThree';
    this.hud.rounds = this.big ? this.calls : 3;
    if (this.big) this.hud.teams = [0, 0];
    this.call(0);
  }
  /** where number n stands on its line */
  lineZ(n: number) {
    const l = this.line;
    return (n - (l - 1) / 2) * (l > 5 ? 5.4 / l : 1.1);
  }
  /** Number n on this side. A short line has people with two numbers, so nobody runs against the computer. */
  private runner(side: number, n: number) {
    if (!this.big) return side;
    const m = this.members(side);
    return m.length ? m[n % m.length] : -1;
  }
  /** which side this person runs for now, or -1 */
  private lane(i: number) {
    return this.s.who.indexOf(i);
  }
  private call(n: number) {
    const num = this.order[n % this.order.length],
      z = this.lineZ(num),
      one = (i: number): Runner => ({
        x: sgn(i) * SLOEK.home,
        z,
        vx: 0,
        vz: 0,
        yaw: -sgn(i) * (Math.PI / 2),
        bend: 0,
        lunge: 0,
        tired: 0,
        plan: this.bot.range(...this.skill.react),
        nerve: this.bot.range(1.2, 4.2),
        ang: this.bot.range(-1, 1),
      });
    this.s = {
      phase: 'call',
      pt: 0,
      number: num,
      r: [one(0), one(1)],
      holder: -1,
      leaf: { x: 0, z: 0 },
      result: -1,
      touched: false,
      calls: n,
      who: [this.runner(0, num), this.runner(1, num)],
    };
    this.hud.round = this.local || this.big ? Math.min(this.hud.rounds, n + 1) : this.hud.round;
    this.words('sloek.listen', 'sloek.listen', { extra: { n: num + 1 } });
    this.emit('ask');
  }
  /** One thing for the two who run, another for the friends in the line. */
  private words(run: CopyKey, rest: CopyKey, more: Partial<Hud> = {}, p?: Params) {
    this.cfg.players.forEach((_, i) => {
      const on = this.lane(i) >= 0;
      this.ctl(i, on ? 'snatch' : 'none', on ? run : rest, more, p);
    });
  }
  protected press(i: number, k: Btn) {
    if (k === 'act' && this.s.phase === 'go' && this.lane(i) >= 0) this.reach(this.lane(i));
  }
  /** i is a side here, not a person */
  private reach(i: number) {
    const s = this.s,
      me = s.who[i as 0 | 1],
      he = s.who[(1 - i) as 0 | 1],
      r = s.r[i as 0 | 1];
    if (r.tired > 0 || r.bend > 0) return;
    if (s.holder < 0 && hypot(r.x - s.leaf.x, r.z - s.leaf.z) <= SLOEK.reach + (this.cfg.assist && this.hand(me) ? 0.15 : 0)) {
      s.holder = i;
      r.bend = 0.2;
      if (this.stats[me]) this.stats[me].grabs++;
      this.emit('grab', { p: i });
      this.ctl(me, 'snatch', 'sloek.home');
      this.ctl(he, 'snatch', 'sloek.chase');
      s.r[(1 - i) as 0 | 1].plan = this.bot.range(...this.skill.react);
      return;
    }
    if (s.holder === i) return;
    r.lunge = 0.24;
    r.tired = 0.7;
    this.emit('dash', { p: i });
  }
  /** What a computer runner wants to do. */
  private think(i: 0 | 1): [number, number] {
    const s = this.s,
      r = s.r[i],
      o = s.r[(1 - i) as 0 | 1],
      q = this.skill;
    r.plan -= STEP;
    if (s.holder === i) {
      // home, bending away from whoever chases
      const dx = sgn(i) * (SLOEK.home + 0.5) - r.x,
        away = clamp((r.z - o.z) * 1.2, -0.8, 0.8) * (hypot(o.x - r.x, o.z - r.z) < 1.6 ? 1 : 0.2);
      return [Math.sign(dx), away];
    }
    if (s.holder >= 0) {
      if (r.plan > 0) return [0, 0];
      const d = hypot(o.x - r.x, o.z - r.z);
      if (d < SLOEK.lunge * 1.02 && r.tired <= 0 && this.bot() < 0.08 * q.aim) this.reach(i);
      return [o.x + o.vx * 0.16 - r.x, o.z + o.vz * 0.16 - r.z];
    }
    if (r.plan > 0 && s.pt < 1) return [0, 0];
    const mine = hypot(r.x - s.leaf.x, r.z - s.leaf.z),
      his = hypot(o.x - s.leaf.x, o.z - s.leaf.z);
    const safe = his - mine > 0.75 - 0.35 * q.aim || s.pt > r.nerve + 2.2;
    if (safe) {
      if (mine < SLOEK.reach * 0.82) this.reach(i);
      return [s.leaf.x - r.x, s.leaf.z - r.z];
    }
    // both close: stay on your own side, sway, and wait for a mistake
    const tx = s.leaf.x + sgn(i) * 0.95,
      tz = s.leaf.z + r.ang * 0.8;
    if (r.plan < -0.7) {
      r.plan = 0;
      r.ang = this.bot.range(-1, 1);
    }
    return [(tx - r.x) * 2, (tz - r.z) * 2];
  }
  protected step() {
    const s = this.s;
    s.pt += STEP;
    if (s.phase === 'call') {
      if (s.pt > 1.5) {
        s.phase = 'go';
        s.pt = 0;
        this.emit('called', { i: s.number });
        this.emit('drum', { v: 1 });
        this.words('sloek.go', 'sloek.cheer', {}, { n: s.number + 1 });
      }
      return;
    }
    if (s.phase === 'over') {
      if (s.pt > 2) this.next();
      return;
    }
    for (const i of [0, 1] as const) {
      const r = s.r[i];
      r.bend = Math.max(0, r.bend - STEP);
      r.lunge = Math.max(0, r.lunge - STEP);
      r.tired = Math.max(0, r.tired - STEP);
      let [wx, wz] = this.hand(s.who[i]) ? this.dir(s.who[i]) : this.think(i);
      const l = hypot(wx, wz);
      if (l > 1) {
        wx /= l;
        wz /= l;
      }
      const top = (s.holder === i ? SLOEK.laden : SLOEK.run) * (r.bend > 0 ? 0.15 : r.lunge > 0 ? 1.35 : r.tired > 0 ? 0.72 : 1),
        dx = wx * top - r.vx,
        dz = wz * top - r.vz,
        d = hypot(dx, dz),
        k = Math.min(1, (SLOEK.accel * STEP) / (d || 1));
      r.vx += dx * k;
      r.vz += dz * k;
      r.x = clamp(r.x + r.vx * STEP, -SLOEK.home - 0.6, SLOEK.home + 0.6);
      r.z = clamp(r.z + r.vz * STEP, -SLOEK.side, SLOEK.side);
    }
    const h = s.holder;
    if (h >= 0) {
      const a = s.r[h as 0 | 1],
        b = s.r[(1 - h) as 0 | 1];
      s.leaf.x = a.x;
      s.leaf.z = a.z;
      if (hypot(a.x - b.x, a.z - b.z) < (b.lunge > 0 ? SLOEK.lunge : SLOEK.touch)) return this.over(1 - h, true);
      if (a.x * sgn(h) >= SLOEK.home - 0.15) return this.over(h, false);
    } else if (s.pt > SLOEK.stall) {
      this.cfg.players.forEach((_, i) => this.note(i, 'sloek.stall', 'info'));
      this.emit('whistle');
      // nobody has come for the leaves for a while: the game is over as it stands
      if (++this.quiet < SLOEK.quiet && (!this.big || s.calls + 1 < this.calls)) this.call(s.calls + 1);
      else this.end();
    }
  }
  private over(w: number, touched: boolean) {
    const s = this.s;
    s.phase = 'over';
    s.pt = 0;
    s.result = w;
    s.touched = touched;
    this.tally[w]++;
    this.quiet = 0;
    const me = s.who[w as 0 | 1];
    if (this.big) this.hud.teams = [this.tally[0], this.tally[1]];
    if (me >= 0 && counts(this, me)) {
      this.stats[me][touched ? 'touches' : 'home']++;
      this.award(`call${this.hud.turn}-${s.calls}`, me, 1);
    }
    this.all('none', null);
    for (const i of [0, 1] as const)
      this.note(
        s.who[i],
        i === w ? (touched ? 'sloek.caught' : 'sloek.scored') : touched ? 'sloek.tagged' : 'sloek.away',
        i === w ? 'great' : 'bad',
      );
    this.emit(touched ? 'tagged' : 'win', { p: w });
    this.emit('roundEnd');
  }
  private next() {
    const n = this.tally[0] + this.tally[1];
    // teams: everybody has run, and then until one side is ahead
    if (this.big) {
      if (this.s.calls + 1 < this.calls || (this.tally[0] === this.tally[1] && this.s.calls < this.calls + 4))
        return this.call(this.s.calls + 1);
      return this.end();
    }
    if (this.local ? n < 3 : Math.max(...this.tally) < SLOEK.need) return this.call(this.s.calls + 1);
    this.end();
  }
  private end() {
    if (this.another()) return;
    this.finish({
      scores: this.hud.scores,
      stats: this.stats,
      statKey: 'sloek.stat',
      unit: 'unit.points',
      record: [...this.hud.scores],
      tip: 'sloek.tip',
      side: this.big ? (this.tally[0] === this.tally[1] ? -1 : this.tally[0] > this.tally[1] ? 0 : 1) : undefined,
      rank: (a, b) => this.hud.scores[b] - this.hud.scores[a] || this.stats[b].home - this.stats[a].home,
    });
  }
}
