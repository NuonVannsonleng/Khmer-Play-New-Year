import { exp } from '../core/dmath';
import type { CopyKey } from '@/i18n/en';
import { BaseSim } from '../core/base';
import { clamp, type Rng, rng } from '../core/rng';
import { type Cmd, type Difficulty, type Handoff, type MatchConfig, STEP, type PlayerStats } from '../core/types';
import { RULES as R, grade } from './rules';
import type { TeanhState } from './sim';

/** A caller, one shared start, and a pull that only ends when the ribbon crosses a line. No clock, no power-ups. */
export const CLASSIC = {
  /** ours */ need: 2,
  beat: 2.45,
  /** the three calls the group answers */ calls: 3,
  callGap: 0.85,
  /** ours: late in a long pull both sides heave harder, so it always ends */ heave: 0.08,
  longest: 32,
} as const;
const BOT: Record<Difficulty, { q: number; miss: number }> = {
  easy: { q: 0.52, miss: 0.2 },
  normal: { q: 0.8, miss: 0.08 },
  hard: { q: 0.97, miss: 0.03 },
};
interface Hands {
  next: 'left' | 'right';
  used: number;
}
export class TeanhClassicSim extends BaseSim<TeanhState> {
  private s!: TeanhState;
  private bot!: Rng;
  private other!: Rng;
  private used = -1;
  private botBeat = 0;
  private selfBeat = 0;
  private holding = false;
  private start = 0;
  /** how the other side feels on this pull */ private form = 0;
  private called = 0;
  /** everybody's feet, when people pull at once */ private feet: Hands[] = [];
  private wins = [0, 0];
  private runs: number[] = [];
  private stats: PlayerStats[] = [];
  constructor(c: MatchConfig) {
    super(c);
    this.init();
  }
  snapshot() {
    return this.s;
  }
  protected init() {
    this.bot = rng(this.cfg.seed, 'pull');
    this.other = rng(this.cfg.seed, 'self');
    this.stats = this.cfg.players.map(() => ({ wins: 0, clean: 0, missed: 0, early: 0 }));
    this.wins = [0, 0];
    this.runs = [];
    if (this.big) this.hud.teams = [0, 0];
    this.hud.rounds = this.local ? 2 : 3;
    this.hud.roundUnit = this.local ? 'hud.turn' : 'hud.pull';
    this.begin(0, 1);
  }
  private begin(player: number, round: number) {
    this.s = {
      phase: 'brace',
      pt: 0,
      time: 0,
      marker: 0,
      vel: 0,
      stamina: 1,
      clean: 0,
      surge: 0,
      botSurge: 0,
      next: 'left',
      next2: 'left',
      lastPull: -9,
      lastQ: 0,
      botPull: -9,
      botQ: 0,
      pulse: 0,
      player,
      result: 0,
    };
    // both people on a shared device meet the same opponent
    if (this.local) this.bot = rng(this.cfg.seed, 'pull');
    this.form = this.bot.range(-0.07, 0.07);
    this.used = -1;
    this.feet = this.cfg.players.map(() => ({ next: 'left', used: -1 }));
    this.botBeat = this.selfBeat = 0;
    this.called = 0;
    this.holding = false;
    this.start = 0.5 + CLASSIC.calls * CLASSIC.callGap + 0.5 + this.bot() * 0.9;
    Object.assign(this.hud, { turn: player, round, scheme: 'tug', enabled: !this.isBot(player), time: null, meters: [] });
    this.talk('teanh.c.ask');
    if (this.live) this.cfg.players.forEach((_, i) => this.seat(i, 'tug', 'teanh.c.ask'));
    this.emit('brace');
  }
  protected onReady(h: Handoff) {
    this.begin(h.to, 2);
  }
  protected onInput(p: number, c: Cmd) {
    const s = this.s;
    if ((p !== s.player && !this.live) || this.isBot(p)) return;
    if (c.t !== 'down' && c.t !== 'up') return;
    if (c.t === 'down' && c.k === 'act') this.holding = true;
    if (c.t === 'up' && c.k === 'act') this.holding = false;
    if (c.t !== 'down' || (c.k !== 'left' && c.k !== 'right')) return;
    if (s.phase === 'brace') {
      // pulling before the drum does nothing at all
      this.stats[p].early++;
      this.talk('teanh.c.early', p);
      return;
    }
    if (s.phase === 'pull') this.pull(c.k, c.ago ?? 0, p);
  }
  /** Words for one person when both are playing, for everyone otherwise. */
  private talk(k: CopyKey | null, p?: number) {
    if (!this.live) this.say(k);
    else
      for (const i of p === undefined ? this.cfg.players.map((_, n) => n) : [p])
        this.seats[i] = { ...this.seats[i], caption: k ? { k } : null };
  }
  private pull(side: 'left' | 'right', ago: number, p: number) {
    const s = this.s,
      own = this.live ? this.feet[p] : null,
      // the picture has the first team on the left
      side1 = this.live && this.sideOf(p) === 1,
      next = own ? own.next : s.next,
      used = own ? own.used : this.used,
      t = s.time - clamp(ago, 0, 0.12),
      n = Math.round(t * CLASSIC.beat),
      err = t - n / CLASSIC.beat,
      q = side !== next || n === used ? 0 : grade(err, 0.03 + (this.cfg.assist ? 0.045 : 0));
    if (side1) {
      s.botPull = s.time;
      s.botQ = q;
    } else {
      s.lastPull = s.time;
      s.lastQ = q;
    }
    if (!q) {
      const me = own ? p : s.player;
      this.stats[me].missed++;
      this.talk(side !== next ? 'teanh.alternate' : err < 0 ? 'teanh.early' : 'teanh.late', me);
      this.emit('slip', { p: side1 ? 1 : 0, i: me });
      return;
    }
    const after = side === 'left' ? 'right' : 'left';
    if (own) {
      own.next = after;
      own.used = n;
      if (p === 0) s.next = after;
      if (p === 1) s.next2 = after;
      // a team pulls as hard as its people do on average, so five can meet four
      s.vel += ((side1 ? -1 : 1) * R.pull * q * this.heave) / this.members(side1 ? 1 : 0).length;
      s.clean++;
      this.stats[p].clean++;
      if (q === 1) this.talk('teanh.cue', p);
      this.emit('pull', { p: side1 ? 1 : 0, v: q, i: p });
      return;
    }
    this.used = n;
    s.next = after;
    this.apply(q);
  }
  private get heave() {
    return 1 + this.s.time * CLASSIC.heave;
  }
  private apply(q: number) {
    const s = this.s;
    s.vel += R.pull * q * this.heave;
    s.clean++;
    this.stats[s.player].clean++;
    if (q === 1) this.talk('teanh.cue', s.player);
    this.emit('pull', { p: 0, v: q });
  }
  protected step() {
    const s = this.s,
      k = BOT[this.cfg.difficulty];
    s.pt += STEP;
    if (s.phase === 'brace') {
      const n = Math.floor((s.pt - 0.5) / CLASSIC.callGap);
      if (n >= this.called && this.called < CLASSIC.calls) {
        this.called++;
        this.emit('chant', { i: this.called });
      } else if (
        this.called === CLASSIC.calls &&
        s.pt > 0.5 + CLASSIC.calls * CLASSIC.callGap &&
        s.pt - STEP <= 0.5 + CLASSIC.calls * CLASSIC.callGap
      )
        this.talk('teanh.c.wait');
      if (s.pt >= this.start) {
        s.phase = 'pull';
        s.pt = 0;
        this.talk('teanh.cue');
        this.emit('call');
        this.emit('drum', { v: 1 });
      }
      return;
    }
    if (s.phase === 'over') {
      if (s.pt > 2.4) this.next();
      return;
    }
    s.time += STEP;
    const ph = s.time * CLASSIC.beat,
      n = Math.round(ph);
    if (Math.floor(ph) > Math.floor(s.pulse)) this.emit('pulse', { i: Math.floor(ph), flag: this.hud.enabled });
    s.pulse = ph;
    if (this.isBot(s.player)) {
      if (Math.floor(ph) > this.selfBeat) {
        this.selfBeat = Math.floor(ph);
        s.next = s.next === 'left' ? 'right' : 'left';
        if (this.other() > 0.1) this.apply(clamp(0.78 + this.other.range(-0.2, 0.2), 0, 1));
      }
    } else if (!this.live && this.cfg.assist && this.holding && n !== this.used && ph >= n) {
      this.used = n;
      s.next = s.next === 'left' ? 'right' : 'left';
      this.apply(R.assistQ);
    }
    if (this.live && Math.floor(ph) > this.botBeat) {
      // the computer pulls for whoever went away
      this.botBeat = Math.floor(ph);
      this.cfg.players.forEach((_, i) => {
        if (!this.isBot(i) || this.bot() < k.miss) return;
        const sd = this.sideOf(i),
          q = clamp(k.q + this.bot.range(-0.2, 0.2), 0.15, 1);
        s.vel += ((sd ? -1 : 1) * R.pull * q * this.heave) / this.members(sd).length;
      });
    }
    if (!this.live && Math.floor(ph) > this.botBeat) {
      this.botBeat = Math.floor(ph);
      const miss = this.bot() < k.miss,
        q = clamp(k.q + this.form + this.bot.range(-0.2, 0.2), 0.15, 1.1);
      if (!miss) {
        s.vel -= R.pull * q * this.heave;
        s.botPull = s.time;
        s.botQ = q;
        if (!this.local && this.stats[1]) this.stats[1].clean++;
        this.emit('pull', { p: 1, v: q });
      }
    }
    s.vel *= exp(-R.drag * STEP);
    s.marker = clamp(s.marker + s.vel * STEP, -R.line, R.line);
    if (Math.abs(s.marker) >= R.line || s.time > CLASSIC.longest) this.over();
  }
  private over() {
    const s = this.s,
      won = s.marker > 0;
    s.phase = 'over';
    s.pt = 0;
    s.result = won ? 1 : -1;
    this.hud.enabled = false;
    this.say(null);
    if (this.live)
      this.cfg.players.forEach((_, i) => {
        const w = (this.sideOf(i) === 0) === won;
        this.seat(i, 'none', null);
        this.tell(i, w ? 'teanh.c.won' : 'teanh.c.lost', w ? 'great' : 'bad');
      });
    else this.toast(won ? 'teanh.c.won' : 'teanh.c.lost', won ? 'great' : 'bad');
    this.emit(won ? 'win' : 'lose', { p: 0 });
    this.emit('roundEnd', { i: this.hud.round - 1 });
    const who = this.local ? s.player : won ? 0 : 1;
    if (this.local) this.runs[s.player] = (won ? 1000 : -1000) + (won ? -s.time : s.time);
    if (won || !this.local) {
      this.wins[who]++;
      for (const m of this.big ? this.members(who) : [who]) {
        if (this.stats[m]) this.stats[m].wins++;
        this.award(`pull${this.hud.round}-${s.player}-${m}`, m, 1);
      }
      if (this.big) this.hud.teams = [this.wins[0], this.wins[1]];
    }
  }
  private next() {
    const s = this.s;
    if (this.local) {
      if (s.player === 0) {
        if (!this.pass(1, 'handoff.same', false)) this.begin(1, 2);
        return;
      }
    } else if (Math.max(...this.wins) < CLASSIC.need) return this.begin(0, this.hud.round + 1);
    const sc = this.hud.scores;
    this.finish({
      scores: sc,
      stats: this.stats,
      statKey: 'teanh.c.stat',
      unit: 'unit.points',
      record: [...sc],
      tip: 'teanh.tipRhythm',
      side: this.big ? (this.wins[0] > this.wins[1] ? 0 : 1) : undefined,
      // sharing a device: the quicker win, or the longer stand, settles equal scores
      rank: (x, y) => sc[y] - sc[x] || (this.local ? this.runs[y] - this.runs[x] : 0),
    });
  }
}
