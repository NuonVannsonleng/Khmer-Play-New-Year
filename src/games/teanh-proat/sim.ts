import { exp } from '../core/dmath';
import { BaseSim } from '../core/base';
import { clamp } from '../core/rng';
import { type Cmd, type Handoff, STEP, type PlayerStats } from '../core/types';
import { RULES as R, grade, pulsePhase, pulseTime, rankKey } from './rules';
import { type Pull, recordPattern } from './bot';

export interface TeanhState {
  phase: 'brace' | 'pull' | 'over';
  pt: number;
  time: number;
  marker: number;
  vel: number;
  stamina: number;
  clean: number;
  surge: number;
  botSurge: number;
  next: 'left' | 'right';
  /** the other person's next foot, when two pull at once */ next2?: 'left' | 'right';
  lastPull: number;
  lastQ: number;
  botPull: number;
  botQ: number;
  pulse: number;
  player: number;
  result: number;
}

/** Marker > 0 means the near team (always drawn on the left) is winning ground. */
export class TeanhSim extends BaseSim<TeanhState> {
  private s!: TeanhState;
  private pattern: Pull[] = [];
  private pi = 0;
  private usedPulse = -1;
  private holding = false;
  private runs: { marker: number; at: number }[] = [];
  private stats: PlayerStats[] = [];
  private self: Pull[] = [];
  private si = 0;
  constructor(c: ConstructorParameters<typeof BaseSim>[0]) {
    super(c);
    this.init();
  }
  snapshot() {
    return this.s;
  }
  protected init() {
    this.pattern = recordPattern(this.cfg.seed, this.cfg.difficulty);
    this.self = recordPattern(this.cfg.seed + 7, this.cfg.difficulty);
    this.runs = [];
    this.stats = this.cfg.players.map(() => ({ clean: 0, missed: 0, surges: 0, ground: 0 }));
    this.hud.rounds = this.local ? 2 : 1;
    this.hud.roundUnit = 'hud.turn';
    this.begin(0);
  }
  private begin(player: number) {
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
      lastPull: -9,
      lastQ: 0,
      botPull: -9,
      botQ: 0,
      pulse: 0,
      player,
      result: 0,
    };
    this.pi = this.si = 0;
    this.usedPulse = -1;
    this.holding = false;
    Object.assign(this.hud, { turn: player, round: player + 1, scheme: 'pull', enabled: !this.isBot(player), time: R.time });
    this.say('teanh.call');
    this.meters();
    this.emit('call');
  }
  protected onReady(h: Handoff) {
    this.begin(h.to);
  }
  protected onInput(p: number, c: Cmd) {
    const s = this.s;
    if (p !== s.player || this.isBot(p)) return;
    if (c.t === 'down' && c.k === 'act') {
      this.holding = true;
      if (s.clean >= R.surgeNeed && s.phase === 'pull') {
        s.surge = R.surgeTime;
        s.clean = 0;
        this.stats[p].surges++;
        this.emit('surge', { p });
        this.say('teanh.surge');
      }
    }
    if (c.t === 'up' && c.k === 'act') this.holding = false;
    if (c.t === 'down' && (c.k === 'left' || c.k === 'right') && s.phase === 'pull') this.pull(c.k, c.ago ?? 0);
  }
  private pull(side: 'left' | 'right', ago: number) {
    const s = this.s,
      t = s.time - clamp(ago, 0, 0.12),
      n = Math.round(pulsePhase(t)),
      err = t - pulseTime(n);
    const q = side !== s.next || n === this.usedPulse ? 0 : grade(err, this.cfg.assist ? 0.045 : 0);
    s.lastPull = s.time;
    if (!q) {
      s.stamina = Math.max(0, s.stamina - R.staminaMiss);
      s.clean = Math.max(0, s.clean - 2);
      s.lastQ = 0;
      this.stats[s.player].missed++;
      if (side !== s.next) this.say('teanh.alternate');
      else this.say(err < 0 ? 'teanh.early' : 'teanh.late');
      this.emit('slip', { p: 0 });
      return;
    }
    this.usedPulse = n;
    s.next = side === 'left' ? 'right' : 'left';
    this.apply(q);
  }
  private apply(q: number) {
    const s = this.s,
      strong = 0.35 + 0.65 * Math.min(1, s.stamina / 0.3);
    s.stamina = Math.max(0, s.stamina - R.staminaPull);
    s.vel += R.pull * q * strong * (s.surge > 0 ? R.surgeGain : 1);
    s.lastQ = q;
    s.lastPull = s.time;
    s.clean = Math.min(R.surgeNeed, s.clean + 1);
    this.stats[s.player].clean++;
    if (s.clean === R.surgeNeed && s.surge <= 0) {
      this.say('teanh.armed');
    } else if (q === 1 && s.surge <= 0 && s.clean < R.surgeNeed) this.say('teanh.cue');
    this.emit('pull', { p: 0, v: q });
  }
  private meters() {
    const s = this.s;
    this.hud.meters = [
      { k: 'teanh.stamina', v: s.stamina, tone: s.stamina < 0.25 ? 'bad' : 'good', mark: 0.25 },
      {
        k: 'teanh.surgeMeter',
        v: s.surge > 0 ? s.surge / R.surgeTime : s.clean / R.surgeNeed,
        tone: s.clean >= R.surgeNeed || s.surge > 0 ? 'great' : 'info',
      },
    ];
  }
  protected step() {
    const s = this.s;
    s.pt += STEP;
    if (s.phase === 'brace') {
      if (s.pt > 2.2) {
        s.phase = 'pull';
        s.pt = 0;
        this.say('teanh.cue');
        this.emit('drum', { v: 1 });
      }
      return;
    }
    if (s.phase === 'over') {
      if (s.pt > 2.4) this.next();
      return;
    }
    s.time += STEP;
    this.hud.time = Math.max(0, R.time - s.time);
    const ph = pulsePhase(s.time);
    if (Math.floor(ph) > Math.floor(s.pulse)) this.emit('pulse', { i: Math.floor(ph), flag: this.hud.enabled });
    s.pulse = ph;
    const n = Math.round(ph),
      pt = pulseTime(n);
    if (this.isBot(s.player)) {
      while (this.si < this.self.length && this.self[this.si].t <= s.time) {
        const p = this.self[this.si++];
        if (p.surge && s.clean >= R.surgeNeed) {
          s.surge = 1;
          s.clean = 0;
          this.emit('surge', { p: 0 });
        }
        s.next = s.next === 'left' ? 'right' : 'left';
        this.apply(p.q);
      }
    } else if (this.cfg.assist && this.holding && n !== this.usedPulse && s.time >= pt) {
      this.usedPulse = n;
      s.next = s.next === 'left' ? 'right' : 'left';
      this.apply(R.assistQ);
    }
    if (s.time - s.lastPull > 0.5) s.stamina = Math.min(1, s.stamina + R.staminaRest * STEP);
    if (s.surge > 0) {
      s.surge -= STEP;
      s.vel += 0.35 * STEP;
    }
    if (s.botSurge > 0) s.botSurge -= STEP;
    while (this.pi < this.pattern.length && this.pattern[this.pi].t <= s.time) {
      const p = this.pattern[this.pi++];
      s.vel -= R.pull * p.q * (p.surge ? R.surgeGain * 0.8 : 1);
      s.botPull = s.time;
      s.botQ = p.q;
      if (!this.local && this.stats[1] && p.q > 0) this.stats[1].clean++;
      if (p.surge && s.botSurge <= 0) {
        s.botSurge = R.surgeTime;
        if (!this.local && this.stats[1]) this.stats[1].surges++;
        this.emit('botSurge', { p: 1 });
        this.say('teanh.brace');
      }
      this.emit('pull', { p: 1, v: p.q });
    }
    s.vel *= exp(-R.drag * STEP);
    s.marker = clamp(s.marker + s.vel * STEP, -R.line, R.line);
    this.meters();
    if (Math.abs(s.marker) >= R.line || s.time >= R.time) this.over();
  }
  private over() {
    const s = this.s;
    s.phase = 'over';
    s.pt = 0;
    this.hud.enabled = false;
    const r = s.marker > R.draw ? 1 : s.marker < -R.draw ? -1 : 0;
    s.result = r;
    this.runs[s.player] = { marker: s.marker, at: s.time };
    this.stats[s.player].ground = Math.round(s.marker * 100);
    this.award(`run${s.player}`, s.player, 0);
    this.toast(r > 0 ? 'teanh.won' : r < 0 ? 'teanh.lost' : 'teanh.draw', r > 0 ? 'great' : r < 0 ? 'bad' : 'info', {
      cm: Math.abs(this.stats[s.player].ground),
    });
    this.say(null);
    this.emit(r > 0 ? 'win' : r < 0 ? 'lose' : 'draw', { p: 0 });
    this.emit('roundEnd', { i: s.player });
    this.hud.scores = this.hud.scores.map((v, i) =>
      i === s.player ? this.stats[i].ground : this.local ? v : -this.stats[0].ground,
    );
  }
  private next() {
    const s = this.s;
    if (this.local && s.player === 0) {
      if (!this.pass(1, 'handoff.same', false)) this.begin(1);
      return;
    }
    const a = this.stats[0],
      tip = a.missed > a.clean * 0.35 ? 'teanh.tipRhythm' : a.surges === 0 ? 'teanh.tipSurge' : 'teanh.tipRest';
    const k0 = rankKey(this.runs[0]);
    if (this.local) {
      const k = [k0, rankKey(this.runs[1])];
      this.finish({
        scores: this.hud.scores,
        stats: this.stats,
        statKey: 'teanh.stat',
        tip,
        unit: 'unit.cm',
        record: k.map((x) => Math.round(x * 10)),
        rank: (x, y) => k[y] - k[x],
      });
    } else {
      const r = this.s.result;
      this.finish({
        scores: this.hud.scores,
        stats: this.stats,
        statKey: 'teanh.stat',
        tip,
        unit: 'unit.cm',
        record: [Math.round(k0 * 10), 0],
        rank: (x, y) => (r === 0 ? 0 : (x === 0 ? -r : r) - (y === 0 ? -r : r)),
      });
    }
  }
}
