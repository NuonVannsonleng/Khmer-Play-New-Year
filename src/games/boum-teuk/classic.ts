import { counts, FestSim, type Legs, legs, legStep, stride } from '../core/fest';
import { clamp } from '../core/rng';
import { type Btn, type MatchConfig, STEP } from '../core/types';

/** Carry water in your mouth from the bucket to an empty bottle. First full bottle wins, or the fuller one at the end. */
export const BOUM = {
  /** ours */ time: 60,
  from: -3,
  to: 3,
  sip: 1.25,
  /** above this you cough it out */ full: 1,
  pour: 1.15,
  bottle: 2.4,
  /** two steps closer together than this shake the water */ rush: 0.15,
} as const;
export interface Carrier {
  st: 'sip' | 'go' | 'pour' | 'back' | 'full';
  x: number;
  mouth: number;
  bottle: number;
  cough: number;
  legs: Legs;
  plan: number;
  want: number;
  trips: number;
  form: number;
}
export interface BoumState {
  phase: 'ready' | 'run' | 'over';
  pt: number;
  time: number;
  c: Carrier[];
  /** the side with the fuller bottles, -1 when level */ won: number;
}
export class BoumSim extends FestSim<BoumState> {
  constructor(c: MatchConfig) {
    super(c);
    this.init();
  }
  protected blank() {
    return { trips: 0, spilled: 0, full: 0 };
  }
  protected begin() {
    this.s = {
      phase: 'ready',
      pt: 0,
      time: BOUM.time,
      won: -1,
      c: Array.from({ length: Math.max(2, this.cfg.players.length) }, () => ({
        st: 'sip',
        x: BOUM.from,
        mouth: 0,
        bottle: 0,
        cough: 0,
        legs: legs(),
        plan: 0.5,
        want: 0.9,
        trips: 0,
        form: this.bot.range(0.66, 0.98),
      })),
    };
    if (this.big) this.hud.teams = [0, 0];
    this.hud.rounds = this.local ? 2 : 1;
    this.hud.round = this.hud.turn + 1;
    this.hud.roundUnit = 'hud.turn';
    this.hud.time = BOUM.time;
    this.all('sip', 'boum.ready');
    this.emit('brace');
  }
  private meters(i: number) {
    const c = this.s.c[i];
    return [
      {
        k: 'boum.mouth' as const,
        v: clamp(c.mouth, 0, 1),
        tone: (c.mouth > 0.9 ? 'great' : 'good') as 'great' | 'good',
        mark: 0.9,
      },
      { k: 'boum.bottle' as const, v: clamp(c.bottle / BOUM.bottle, 0, 1), tone: 'info' as const },
    ];
  }
  private show(i: number) {
    const c = this.s.c[i],
      m = { meters: this.meters(i) };
    if (c.st === 'full') this.ctl(i, 'none', 'boum.done', m);
    else if (c.cough > 0) this.ctl(i, 'sip', 'boum.cough', m);
    else if (c.st === 'sip') this.ctl(i, 'sip', c.mouth > 0.86 ? 'boum.letgo' : 'boum.sip', m);
    else if (c.st === 'pour') this.ctl(i, 'pour', 'boum.pour', m);
    else this.ctl(i, 'sprint', c.st === 'go' ? 'boum.go' : 'boum.back', m);
  }
  protected press(i: number, k: Btn) {
    if (this.s.phase !== 'run' || (k !== 'left' && k !== 'right')) return;
    this.foot(i, k);
  }
  protected lift(i: number, k: Btn) {
    if (k === 'act' && this.s.phase === 'run') this.depart(i);
  }
  /** Mouth shut: off you go. */
  private depart(i: number) {
    const c = this.s.c[i];
    if (c.st !== 'sip' || c.cough > 0 || c.mouth < 0.15) return;
    c.st = 'go';
    c.legs = legs();
    this.emit('gulp', { p: i });
  }
  private spill(i: number, n: number) {
    const c = this.s.c[i];
    if (c.st !== 'go' || !c.mouth) return;
    const k = Math.min(c.mouth, n);
    c.mouth -= k;
    if (this.stats[i] && counts(this, i)) this.stats[i].spilled += Math.round(k * 100);
    this.emit('spill', { p: i, v: k });
  }
  private foot(i: number, side: 'left' | 'right') {
    const c = this.s.c[i];
    if (c.st !== 'go' && c.st !== 'back') return;
    const quick = c.legs.since < BOUM.rush,
      ok = stride(c.legs, side);
    if (!ok) {
      this.note(i, 'boum.wrong', 'bad');
      this.spill(i, 0.12);
      this.emit('stumble', { p: i });
    } else {
      this.emit('step', { p: i });
      if (quick) {
        this.spill(i, this.cfg.assist ? 0.03 : 0.06);
        if (c.st === 'go') this.note(i, 'boum.slow', 'info');
      }
    }
  }
  protected step() {
    const s = this.s;
    s.pt += STEP;
    if (s.phase === 'ready') {
      if (s.pt > 1.4) {
        s.phase = 'run';
        s.pt = 0;
        this.emit('call');
        this.emit('drum', { v: 1 });
      }
      return;
    }
    if (s.phase === 'over') {
      if (s.pt > 2.3) this.close();
      return;
    }
    s.time = Math.max(0, s.time - STEP);
    this.hud.time = s.time;
    if (this.big) this.hud.teams = this.sides();
    for (const [i, c] of s.c.entries()) {
      if (c.st === 'full') continue;
      const me = this.hand(i),
        hold = me ? this.keys[i].act : false;
      c.cough = Math.max(0, c.cough - STEP);
      c.plan -= STEP;
      legStep(c.legs);
      if (c.st === 'sip') {
        if (c.cough <= 0 && (hold || (!me && c.plan < 0))) {
          c.mouth += STEP / BOUM.sip;
          if (me && this.cfg.assist) c.mouth = Math.min(c.mouth, 0.97);
          if (c.mouth >= BOUM.full) {
            c.mouth = 0.35;
            c.cough = 0.9;
            this.note(i, 'boum.coughed', 'bad');
            this.emit('cough', { p: i });
          } else if (!me && c.mouth >= c.want) {
            this.depart(i);
            c.plan = 0.25;
          }
        }
      } else if (c.st === 'go' || c.st === 'back') {
        if (!me && c.plan < 0) {
          this.foot(i, this.bot() < this.skill.slip * 0.3 ? (c.legs.foot === 'left' ? 'right' : 'left') : c.legs.foot);
          c.plan = (c.form / this.skill.pace) * this.bot.range(0.9, 1.2);
        }
        c.x += (c.st === 'go' ? 1 : -1) * c.legs.v * STEP * 0.82;
        if (c.st === 'go' && c.x >= BOUM.to) {
          c.x = BOUM.to;
          c.st = 'pour';
          c.legs = legs();
          c.plan = this.bot.range(...this.skill.react) * 0.5;
        } else if (c.st === 'back' && c.x <= BOUM.from) {
          c.x = BOUM.from;
          c.st = 'sip';
          c.legs = legs();
          c.plan = this.bot.range(...this.skill.react) * 0.5;
          c.want = this.bot() < this.skill.slip * 0.7 ? 1.2 : this.bot.range(0.5 + 0.38 * this.skill.aim, 0.96);
        }
      } else if (hold || (!me && c.plan < 0)) {
        const k = Math.min(c.mouth, BOUM.pour * STEP);
        c.mouth -= k;
        c.bottle += k;
        if (c.bottle >= BOUM.bottle) {
          c.bottle = BOUM.bottle;
          // in teams, every bottle on one side has to be full
          if (!this.big || this.members(this.sideOf(i)).every((m) => s.c[m].bottle >= BOUM.bottle)) {
            this.over();
            return;
          }
          c.st = 'full';
          c.mouth = 0;
          this.emit('poured', { p: i });
        }
        if (c.mouth <= 1e-6) {
          c.mouth = 0;
          c.st = 'back';
          c.trips++;
          c.plan = 0.2;
          if (this.stats[i] && counts(this, i)) this.stats[i].trips++;
          this.emit('poured', { p: i });
        }
      }
      this.show(i);
    }
    if (s.time <= 0) this.over();
  }
  /** How full a team's bottles are on average, so that five can meet four. */
  private sides(): [number, number] {
    const f = (k: number) => {
      const m = this.members(k);
      return Math.round(m.reduce((a, i) => a + this.pct(i), 0) / Math.max(1, m.length));
    };
    return [f(0), f(1)];
  }
  private pct(i: number) {
    return Math.round((this.s.c[i].bottle / BOUM.bottle) * 100);
  }
  private over() {
    const s = this.s,
      p = s.c.map((_, i) => this.pct(i)),
      two = this.big ? this.sides() : p;
    s.phase = 'over';
    s.pt = 0;
    this.all('none', null, { meters: [] });
    this.cfg.players.forEach((_, i) => {
      if (counts(this, i)) {
        this.award(`bottle-${i}`, i, p[i]);
        this.stats[i].full = p[i];
      }
      const k = this.sideOf(i),
        me = two[k],
        o = two[1 - k];
      this.note(i, me > o ? 'boum.won' : me < o ? 'boum.lost' : 'boum.even', me >= o ? 'great' : 'info', { n: p[i] });
    });
    if (this.big) this.hud.teams = [two[0], two[1]];
    s.won = two[0] === two[1] ? -1 : two[0] > two[1] ? 0 : 1;
    this.emit('win', { p: s.won });
    this.emit('roundEnd');
  }
  private close() {
    if (this.another()) return;
    this.finish({
      scores: this.hud.scores,
      stats: this.stats,
      statKey: 'boum.stat',
      unit: 'unit.full',
      record: [...this.hud.scores],
      tip: 'boum.tip',
      side: this.big ? this.s.won : undefined,
      rank: (a, b) => this.hud.scores[b] - this.hud.scores[a] || this.stats[a].spilled - this.stats[b].spilled,
    });
  }
}
