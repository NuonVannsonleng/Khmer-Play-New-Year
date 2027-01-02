import type { CopyKey } from '@/i18n/en';
import { counts, FestSim, type Legs, legs, legStep, stride } from '../core/fest';
import { TAU, wrapAngle } from '../core/rng';
import { type Btn, type MatchConfig, type Scheme, STEP } from '../core/types';

/**
 * Couples stand all round a ring, and one couple walks round the outside. Beside any couple they like, they cut
 * between them. Both couples run, opposite ways. Where they meet they swap partners, then race for the empty place.
 * First in stays; the others walk next, from there. With many people two chases go on at once.
 */
export const PONG = {
  /** couples, walkers included, when few people play */ couples: 7,
  /** from this many couples on, two of them walk */ two: 9,
  /** metres of ring for each couple */ room: 1.72,
  outside: 0.68,
  /** the second chase runs a little farther out */ apart: 0.5,
  walk: 1.55,
  /** how near to a couple you have to be, in metres */ near: 0.62,
  /** walk at least this far first, in metres */ start: 1.3,
  /** how long the swap takes: a quick press, or a slow fumble */ swap: [0.18, 0.75] as [number, number],
  /** seconds: alone, sharing a device (each), online */ time: [110, 65, 130],
  /** a person moves their couple more than a computer partner does */ weight: 0.7,
} as const;
export interface Couple {
  who: [number, number];
  /** which place they stand in, or -1 on the outside */ place: number;
}
export interface Runner {
  couple: number;
  /** metres run since the cut */ run: number;
  v: number;
  /** time left changing partners, or -1 before, -2 after */ swap: number;
  pressed: boolean;
  home: boolean;
}
export interface Chase {
  phase: 'walk' | 'run' | 'over';
  pt: number;
  /** where the walkers are, as an angle that keeps growing */ a: number;
  walked: number;
  /** the empty place */ gap: number;
  /** walkers, and the couple they cut */ side: [Runner, Runner];
  /** couple beside the walkers now, or -1 */ beside: number;
  result: number;
  /** computer walkers: cut this couple, after this many metres */ want: number;
  after: number;
}
export interface PongState {
  phase: 'play' | 'end';
  pt: number;
  couples: Couple[];
  chases: Chase[];
  legs: Legs[];
  plan: number[];
}
const runner = (couple: number): Runner => ({ couple, run: 0, v: 0, swap: -1, pressed: false, home: false });
export class PongSim extends FestSim<PongState> {
  readonly couples: number;
  readonly places: number;
  readonly walkers: number;
  readonly bodies: number;
  readonly ring: number;
  private role: string[] = [];
  /** when each person last had something to do: nobody waits too long */ private seen: number[] = [];
  constructor(c: MatchConfig) {
    super(c);
    const n = c.players.length;
    // up to five people lead a couple each; after that they make couples with each other
    this.couples = Math.max(PONG.couples, Math.ceil(n / 2) + 1);
    this.walkers = this.couples >= PONG.two ? 2 : 1;
    this.places = this.couples - this.walkers;
    this.bodies = this.couples * 2;
    this.ring = (this.places * PONG.room) / TAU;
    this.init();
  }
  lane(chase: number) {
    return this.ring + PONG.outside + chase * PONG.apart;
  }
  lap(chase: number) {
    return TAU * this.lane(chase);
  }
  angle(place: number) {
    return (place / this.places) * TAU;
  }
  protected blank() {
    return { won: 0, swaps: 0, early: 0 };
  }
  protected begin(player: number) {
    const n = this.cfg.players.length,
      solo = n < 6;
    this.hud.roundUnit = 'match.time';
    this.hud.rounds = 1;
    let extra = n;
    const couples: Couple[] = Array.from({ length: this.couples }, (_, i) => ({
      who: solo ? [i < n ? i : extra++, extra++] : [2 * i < n ? 2 * i : extra++, 2 * i + 1 < n ? 2 * i + 1 : extra++],
      place: -1,
    }));
    // on a shared device each person walks first in their own go
    if (player) couples.reverse();
    const first = couples.findIndex((c) => c.who.includes(player));
    couples.unshift(...couples.splice(first, 1));
    // friends who play are spread round the ring, not side by side
    const step = this.places % 3 ? 3 : this.places % 2 ? 2 : 1;
    for (let i = this.walkers; i < couples.length; i++) couples[i].place = ((i - this.walkers) * step + 1) % this.places;
    this.role = [];
    this.seen = this.cfg.players.map(() => 0);
    this.s = {
      phase: 'play',
      pt: 0,
      couples,
      chases: [],
      legs: Array.from({ length: this.bodies }, legs),
      plan: Array<number>(this.bodies).fill(0),
    };
    for (let k = 0; k < this.walkers; k++) this.s.chases.push(this.walk(k, (k * TAU) / this.walkers));
    this.emit('music', { flag: true });
    this.cues();
  }
  private walk(couple: number, a: number): Chase {
    return {
      phase: 'walk',
      pt: 0,
      a,
      walked: 0,
      gap: -1,
      side: [runner(couple), runner(-1)],
      beside: -1,
      result: -1,
      want: -1,
      after: this.bot.range(2.5, 7),
    };
  }
  /** people moving a couple right now */
  private people(c: number) {
    return this.s.couples[c].who.filter((i) => this.hand(i));
  }
  private chaseOf(i: number): [Chase, Runner, 0 | 1] | null {
    for (const ch of this.s.chases)
      for (const k of [0, 1] as const) {
        const q = ch.side[k];
        if (q.couple >= 0 && this.s.couples[q.couple].who.includes(i)) return [ch, q, k];
      }
    return null;
  }
  private time() {
    return PONG.time[this.live ? 2 : this.local ? 1 : 0];
  }
  protected press(i: number, k: Btn) {
    const s = this.s,
      at = this.chaseOf(i);
    if (s.phase !== 'play') return;
    if (!at) {
      if ((k === 'left' || k === 'right') && s.legs[i].trip <= 0) {
        s.legs[i].trip = 0.45;
        this.stats[i].early++;
        this.note(i, 'pong.early', 'bad');
        this.emit('slip', { p: i });
      }
      return;
    }
    const [ch, q, side] = at;
    if (ch.phase === 'walk') {
      if (side || k !== 'act') return;
      if (ch.beside >= 0) this.cut(ch, ch.beside, i);
      else this.note(i, 'pong.far', 'info');
    } else if (ch.phase === 'run') {
      if (k === 'act') this.change(q, i);
      else if (k === 'left' || k === 'right') this.foot(q, i, k);
    }
  }
  private foot(q: Runner, i: number, k: 'left' | 'right') {
    if (q.swap >= 0 || q.home) return;
    this.emit(stride(this.s.legs[i], k) ? 'step' : 'stumble', { p: i });
  }
  private change(q: Runner, i: number) {
    if (q.swap <= PONG.swap[0] || q.pressed) return;
    q.pressed = true;
    q.swap = PONG.swap[0];
    if (this.stats[i]) this.stats[i].swaps++;
    for (const p of this.s.couples[q.couple].who) this.note(p, 'pong.swapped', 'great');
  }
  /** The hand comes down between the two: now everybody runs. */
  private cut(ch: Chase, target: number, by: number) {
    const s = this.s,
      c = s.couples[target];
    ch.phase = 'run';
    ch.pt = 0;
    ch.gap = c.place;
    ch.beside = -1;
    ch.a = this.angle(c.place);
    c.place = -1;
    ch.side[1] = runner(target);
    for (const k of [0, 1] as const) {
      const form = this.bot.range(0.7, 1.14);
      for (const i of s.couples[ch.side[k].couple].who) {
        s.legs[i] = { ...legs(), trip: s.legs[i].trip };
        s.plan[i] = (k ? this.bot.range(...this.skill.react) * 0.8 : 0.12) * form;
        if (i < this.seen.length) this.seen[i] = this.t;
      }
    }
    this.emit('touch', { p: by, i: s.chases.indexOf(ch) });
    this.emit('drum', { v: 1 });
    this.emit('music', { flag: false });
    this.cues();
  }
  /** Computer walkers like to cut people, most of all those who have waited longest. */
  private choose(ch: Chase) {
    const s = this.s,
      free = s.couples.map((_, i) => i).filter((i) => s.couples[i].place >= 0 && !s.chases.some((x) => x !== ch && x.want === i));
    const wait = (i: number) =>
      Math.max(
        0,
        ...s.couples[i].who
          .filter((p) => p < this.cfg.players.length)
          .map((p) => (this.hand(p) || this.cfg.players.length < 3 ? 2.2 : 1) * (4 + this.t - this.seen[p])),
      );
    const all = free.map((i) => 1.5 + wait(i)),
      sum = all.reduce((a, b) => a + b, 0);
    let x = this.bot() * sum;
    for (let k = 0; k < free.length; k++) if ((x -= all[k]) <= 0) return free[k];
    return free[0] ?? -1;
  }
  protected step() {
    const s = this.s;
    s.pt += STEP;
    s.legs.forEach(legStep);
    if (s.phase !== 'play') return;
    const left = this.time() - s.pt;
    this.hud.time = Math.max(0, left);
    if (s.chases.some((c) => c.phase === 'walk') && this.tick % 30 === 0) this.emit('beat', { i: Math.floor(this.tick / 30) });
    s.chases.forEach((ch, k) => {
      ch.pt += STEP;
      if (ch.phase === 'walk') {
        if (left > 0) this.walking(ch, k);
      } else if (ch.phase === 'run') this.running(ch, k);
      else if (ch.pt > 1.9 && left > 0) {
        // whoever was left without a place walks on from there
        const q = ch.side[1 - ch.result];
        s.chases[k] = this.walk(q.couple, ch.a);
        this.emit('music', { flag: true });
        this.cues();
      }
    });
    if (left <= 0 && s.chases.every((c) => c.phase === 'walk' || (c.phase === 'over' && c.pt > 1.9))) this.close();
  }
  private walking(ch: Chase, k: number) {
    const s = this.s,
      r = this.lane(k),
      d = PONG.walk * STEP;
    ch.a += d / r;
    ch.walked += d;
    let best = -1,
      near: number = PONG.near;
    s.couples.forEach((c, i) => {
      if (c.place < 0) return;
      const x = Math.abs(wrapAngle(this.angle(c.place) - ch.a)) * r;
      if (x < near) {
        near = x;
        best = i;
      }
    });
    const now = ch.walked > PONG.start ? best : -1;
    if (now !== ch.beside) {
      ch.beside = now;
      this.cues();
    }
    if (now < 0) return;
    const mine = this.people(ch.side[0].couple).length > 0;
    if (!mine && ch.want < 0 && ch.walked > ch.after) ch.want = this.choose(ch);
    // people may walk a whole time round; then the nearest couple it is
    if (mine ? ch.walked > this.lap(k) * 1.15 : (now === ch.want && near < 0.2) || ch.walked > this.lap(k) * 1.6)
      this.cut(ch, now, s.couples[ch.side[0].couple].who[0]);
  }
  private running(ch: Chase, n: number) {
    const s = this.s,
      lap = this.lap(n);
    for (const k of [0, 1] as const) {
      const q = ch.side[k],
        who = s.couples[q.couple].who,
        mine = who.filter((i) => this.hand(i));
      for (const i of who) {
        if (mine.includes(i)) continue;
        s.plan[i] -= STEP;
        if (s.plan[i] >= 0) continue;
        if (q.swap > PONG.swap[0] && !mine.length) this.change(q, i);
        else if (q.swap < 0) {
          const f = s.legs[i].foot;
          this.foot(q, i, this.bot() < this.skill.slip ? (f === 'left' ? 'right' : 'left') : f);
          s.plan[i] = this.bot.range(0.82, 1.2) / this.skill.pace;
        }
      }
      // hand in hand, a couple moves as fast as the two of them together
      const [a, b] = who.map((i) => s.legs[i].v),
        w = mine.length === 1 ? (mine[0] === who[0] ? PONG.weight : 1 - PONG.weight) : 0.5;
      q.v = a * w + b * (1 - w);
      if (q.swap >= 0) {
        q.swap -= STEP;
        if (q.swap <= 0) {
          q.swap = -2;
          this.cues();
        }
      } else q.run += q.v * STEP;
    }
    const [a, b] = ch.side;
    // face to face: everyone takes a new partner
    if (a.swap === -1 && a.run + b.run >= lap - 0.9) {
      const A = s.couples[a.couple],
        B = s.couples[b.couple];
      [A.who[1], B.who[1]] = [B.who[1], A.who[1]];
      for (const q of ch.side) {
        q.swap = PONG.swap[1];
        for (const i of s.couples[q.couple].who) {
          s.legs[i].v *= 0.5;
          s.plan[i] = this.bot.range(...this.skill.react) * 0.75;
        }
      }
      this.emit('swap', { i: n });
      this.cues();
    }
    const done = ([0, 1] as const).filter((i) => ch.side[i].run >= lap - 0.25);
    if (done.length) this.over(ch, n, done.length > 1 ? (a.run >= b.run ? 0 : 1) : done[0]);
    else if (ch.pt > 25) this.over(ch, n, a.run >= b.run ? 0 : 1);
  }
  private over(ch: Chase, n: number, w: 0 | 1) {
    const s = this.s,
      q = ch.side[w],
      c = s.couples[q.couple];
    ch.phase = 'over';
    ch.pt = 0;
    ch.result = w;
    q.home = true;
    c.place = ch.gap;
    for (const k of [0, 1] as const)
      for (const i of s.couples[ch.side[k].couple].who) {
        if (i >= this.cfg.players.length) continue;
        if (k === w && counts(this, i)) {
          this.stats[i].won++;
          this.award(`go${this.hud.turn}-${this.tick}-${i}`, i, 1);
        }
        this.note(i, k === w ? 'pong.in' : 'pong.left', k === w ? 'great' : 'info');
      }
    this.emit('win', { p: c.who[0], i: n });
    this.cues();
  }
  /** Buttons and advice, only when somebody's part has changed. */
  private cues() {
    this.cfg.players.forEach((_, i) => {
      const at = this.chaseOf(i);
      let sc: Scheme = 'none',
        k: CopyKey = 'pong.wait';
      if (at) {
        const [ch, q, side] = at;
        if (ch.phase === 'walk') {
          sc = side ? 'none' : 'tap';
          k = ch.beside >= 0 ? 'pong.now' : 'pong.walk';
        } else if (ch.phase === 'run') {
          sc = q.swap >= 0 ? 'swap' : 'sprint';
          k = q.swap >= 0 ? 'pong.swap' : q.swap === -2 ? 'pong.home' : 'pong.run';
        } else k = ch.result === side ? 'pong.stay' : 'pong.next';
      }
      if (this.role[i] === sc + k) return;
      this.role[i] = sc + k;
      this.ctl(i, sc, k);
    });
  }
  private close() {
    this.emit('roundEnd', { i: this.hud.turn });
    if (this.another()) return;
    this.s.phase = 'end';
    this.hud.time = null;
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
