import { cos, sin } from '../core/dmath';
import { counts, FestSim } from '../core/fest';
import { clamp, lerp } from '../core/rng';
import { type Btn, type MatchConfig, STEP } from '../core/types';

/** A jicama on a string, hands behind the back. Whoever has eaten more when time is up wins; finishing it wins at once. */
export const KHAM = {
  /** ours */ time: 35,
  bites: 14,
  string: 1.15,
  /** how close to the mouth it must swing */ reach: 0.1,
  sweet: 0.042,
  chew: 0.42,
  bump: 0.7,
} as const;
export interface Fruit {
  /** swing angle and its speed */ th: number;
  w: number;
  /** slow turning of the string */ roll: number;
  left: number;
  chew: number;
  bump: number;
  plan: number;
  last: number;
}
export interface KhamState {
  phase: 'ready' | 'eat' | 'over';
  pt: number;
  time: number;
  fruit: Fruit[];
  /** the side that ate more, -1 when level */ won: number;
}
export class KhamSim extends FestSim<KhamState> {
  constructor(c: MatchConfig) {
    super(c);
    this.init();
  }
  protected blank() {
    return { bites: 0, big: 0, missed: 0 };
  }
  protected begin() {
    this.s = {
      phase: 'ready',
      pt: 0,
      time: KHAM.time,
      won: -1,
      fruit: Array.from({ length: Math.max(2, this.cfg.players.length) }, (_, i) => ({
        th: 0.34 * (i % 2 ? -1 : 1),
        w: 0,
        roll: 0,
        left: KHAM.bites,
        chew: 0,
        bump: 0,
        plan: 0.4,
        last: -9,
      })),
    };
    if (this.big) this.hud.teams = [0, 0];
    this.hud.rounds = this.local ? 2 : 1;
    this.hud.round = this.hud.turn + 1;
    this.hud.roundUnit = 'hud.turn';
    this.hud.time = KHAM.time;
    this.all('bite', 'kham.ready');
    this.emit('brace');
  }
  /** What a team ate, for each person in it, so that five can meet four. */
  private sides(): [number, number] {
    const f = (k: number) => {
      const m = this.members(k);
      return Math.round((m.reduce((a, i) => a + KHAM.bites - this.s.fruit[i].left, 0) / Math.max(1, m.length)) * 10) / 10;
    };
    return [f(0), f(1)];
  }
  /** sideways distance from the mouth */
  off(f: Fruit, ago = 0) {
    return sin(f.th - f.w * ago) * KHAM.string;
  }
  protected press(i: number, k: Btn, ago: number) {
    if (k !== 'act' || this.s.phase !== 'eat') return;
    this.bite(i, ago);
  }
  private bite(i: number, ago = 0) {
    const f = this.s.fruit[i];
    if (!f || f.chew > 0 || f.bump > 0 || !f.left) return;
    const d = Math.abs(this.off(f, ago)),
      reach = KHAM.reach + (this.cfg.assist && this.hand(i) ? 0.05 : 0),
      st = this.stats[i];
    f.last = this.s.pt;
    if (d <= reach) {
      const big = d <= KHAM.sweet,
        n = Math.min(f.left, big ? 2 : 1);
      f.left -= n;
      f.chew = KHAM.chew;
      // the bite sends it swinging again, a little faster every time
      f.w = (this.env() < 0.5 ? -1 : 1) * lerp(1.1, 1.75, this.env()) * (1 + (KHAM.bites - f.left) * 0.018);
      if (counts(this, i)) {
        if (st) {
          st.bites += n;
          if (big) st.big++;
        }
        this.award(`bite-${i}-${f.left}`, i, n);
        if (this.big) this.hud.teams = this.sides();
      }
      this.note(i, big ? 'kham.big' : 'kham.good', big ? 'great' : 'good');
      this.emit('bite', { p: i, v: n, flag: big });
      // in teams, everybody on one side has to finish
      if (!f.left && (!this.big || this.members(this.sideOf(i)).every((m) => !this.s.fruit[m].left))) this.over();
    } else {
      f.bump = KHAM.bump;
      f.w += Math.sign(f.th || 1) * 0.9;
      if (st && counts(this, i)) st.missed++;
      this.note(i, 'kham.bump', 'bad');
      this.emit('bump', { p: i });
    }
  }
  protected step() {
    const s = this.s;
    s.pt += STEP;
    for (const [i, f] of s.fruit.entries()) {
      // a real pendulum, with a friend who keeps the pole moving
      f.w += -(9.81 / KHAM.string) * sin(f.th) * STEP * 0.72;
      f.w *= 1 - 0.16 * STEP;
      if (Math.abs(f.th) < 0.03 && Math.abs(f.w) < 0.75) f.w += (f.w < 0 ? -1 : 1) * 0.35;
      f.th = clamp(f.th + f.w * STEP, -0.85, 0.85);
      f.roll = 0.5 * sin(s.pt * 1.7 + i * 2) + 0.3 * cos(s.pt * 0.6);
      f.chew = Math.max(0, f.chew - STEP);
      f.bump = Math.max(0, f.bump - STEP);
    }
    if (s.phase === 'ready') {
      if (s.pt > 1.4) {
        s.phase = 'eat';
        s.pt = 0;
        this.emit('call');
        this.emit('drum', { v: 1 });
        this.all('bite', 'kham.cue');
      }
      return;
    }
    if (s.phase === 'over') {
      if (s.pt > 2.2) this.close();
      return;
    }
    s.time = Math.max(0, s.time - STEP);
    this.hud.time = s.time;
    for (const [i, f] of s.fruit.entries()) {
      if (this.hand(i) || f.chew > 0 || f.bump > 0) continue;
      f.plan -= STEP;
      if (f.plan > 0 || Math.abs(this.off(f)) > 0.16) continue;
      // computer friends snap as it comes past, some of them too soon
      const late = this.bot.range(-1, 1) * (1.15 - this.skill.aim) * 0.2;
      if (Math.abs(this.off(f) + late) < 0.05) {
        this.bite(i);
        f.plan = this.bot.range(...this.skill.react) + 0.35;
      }
    }
    if (s.phase === 'eat' && s.time <= 0) this.over();
  }
  private over() {
    const s = this.s,
      ate = s.fruit.map((f) => KHAM.bites - f.left);
    if (s.phase === 'over') return;
    s.phase = 'over';
    s.pt = 0;
    this.all('none', null);
    const two = this.big ? this.sides() : ate;
    s.fruit.forEach((_, i) => {
      const k = this.sideOf(i),
        me = two[k],
        o = two[1 - k];
      this.note(i, me > o ? 'kham.won' : me < o ? 'kham.lost' : 'kham.even', me >= o ? 'great' : 'info', { n: ate[i] });
    });
    s.won = two[0] === two[1] ? -1 : two[0] > two[1] ? 0 : 1;
    this.emit('win', { p: s.won });
    this.emit('roundEnd');
  }
  private close() {
    if (this.another()) return;
    this.finish({
      scores: this.hud.scores,
      stats: this.stats,
      statKey: 'kham.stat',
      unit: 'unit.bites',
      record: [...this.hud.scores],
      tip: 'kham.tip',
      side: this.big ? this.s.won : undefined,
      rank: (a, b) => this.hud.scores[b] - this.hud.scores[a] || this.stats[a].missed - this.stats[b].missed,
    });
  }
}
