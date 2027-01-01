import { exp } from '../core/dmath';
import { BaseSim } from '../core/base';
import { TAU, clamp, type Rng, rng, wrapAngle } from '../core/rng';
import { type Cmd, type Handoff, type MatchConfig, STEP, type PlayerStats } from '../core/types';
import { type Alert, type Mood, RULES as R, moodAt, nearest, pressure, schedule, seatAngle } from './rules';

type Phase = 'ready' | 'walk' | 'away' | 'chase' | 'end';
export interface LeakState {
  phase: Phase;
  pt: number;
  player: number;
  run: number;
  angle: number;
  travelled: number;
  speed: number;
  sneaking: boolean;
  moods: Mood[];
  suspicion: number[];
  target: number;
  scarf: { on: number; angle: number } | null;
  sinceDrop: number;
  noticedAt: number | null;
  chaser: { angle: number; gap: number } | null;
  seatLeft: number;
  nextFoot: 'left' | 'right';
  result: 'seat' | 'reclaim' | 'tagged' | 'laps' | null;
  hint: number;
  eligible: boolean;
  /** whose avatar walks, when it is not the player's */ walker?: number;
  /** classic, sitting down: is the cloth still to be seen in the walker's hands? */ inHand?: boolean;
  /** classic, sitting down: the chair the player keeps */ seated?: number;
}

/** The walker moves anticlockwise seen from above. Angles are measured around the circle's centre. */
export class LeakSim extends BaseSim<LeakState> {
  protected s!: LeakState;
  protected plan: Alert[] = [];
  protected held = false;
  protected bot!: Rng;
  protected stats: PlayerStats[] = [];
  protected botTotals: number[] = [];
  protected botPick = 0;
  protected footT = -1;
  protected patience = 9;
  constructor(
    c: MatchConfig,
    protected headless = false,
  ) {
    super(c);
    this.init();
  }
  snapshot() {
    return this.s;
  }
  protected init() {
    this.bot = rng(this.cfg.seed, 'bot');
    this.stats = this.cfg.players.map(() => ({ seats: 0, reclaims: 0, tags: 0, lead: 0, early: 0 }));
    this.hud.rounds = R.runs;
    this.hud.roundUnit = 'hud.run';
    this.botTotals = [];
    if (!this.local && !this.headless && this.isBot(1)) {
      const g = new LeakSim(
        { ...this.cfg, players: [{ ...this.cfg.players[1] }], practice: false, botSeed: this.cfg.seed + 911 },
        true,
      );
      for (let i = 0; i < 60 * 200 && !g.done; i++) g.fixedStep();
      this.botTotals = g.runScores;
      this.stats[1] = { ...g.stats[0] };
    }
    this.begin(0, 0);
  }
  runScores: number[] = [];
  protected runT = 0;
  protected begin(player: number, run: number) {
    this.plan = schedule(this.cfg.seed, run, this.cfg.difficulty);
    this.s = {
      phase: 'ready',
      pt: 0,
      player,
      run,
      angle: seatAngle(0) - 0.42,
      travelled: 0,
      speed: 0,
      sneaking: false,
      moods: this.plan.map(() => 'calm'),
      suspicion: this.plan.map(() => 0),
      target: -1,
      scarf: null,
      sinceDrop: 0,
      noticedAt: null,
      chaser: null,
      seatLeft: 0,
      nextFoot: 'left',
      result: null,
      hint: -1,
      eligible: false,
    };
    this.held = false;
    this.footT = -1;
    this.runT = 0;
    const r = rng((this.cfg.botSeed ?? this.cfg.seed) + run * 17 + player, 'botrun');
    this.botPick = 2 + r.int(5);
    this.patience = 9;
    Object.assign(this.hud, { turn: player, round: run + 1, scheme: 'circle', enabled: !this.isBot(player), time: null });
    this.say('leak.cue');
  }
  protected onReady(h: Handoff) {
    this.begin(h.to, this.nextRun);
  }
  protected nextRun = 0;
  protected onInput(p: number, c: Cmd) {
    const s = this.s;
    if (p !== s.player || this.isBot(p)) return;
    if (c.t === 'down' || c.t === 'up') {
      if (c.k === 'alt') this.held = c.t === 'down';
      if (c.t === 'down' && c.k === 'act' && s.phase === 'walk') this.drop();
      if (c.t === 'down' && (c.k === 'left' || c.k === 'right') && s.phase === 'chase') this.foot(c.k);
    }
  }
  protected chaseSpeed() {
    return R.chaser[this.cfg.difficulty];
  }
  protected foot(k: 'left' | 'right') {
    const s = this.s;
    if (k !== s.nextFoot) {
      s.speed = Math.max(R.runMin * 0.8, s.speed - 0.45);
      this.emit('stumble', { p: s.player });
      return;
    }
    const gap = this.footT < 0 ? 0.25 : s.pt - this.footT;
    this.footT = s.pt;
    s.nextFoot = k === 'left' ? 'right' : 'left';
    s.speed = Math.min(R.runMax, s.speed + (gap < 0.09 ? 0.05 : 0.34));
    this.emit('step', { p: s.player, v: 1 });
  }
  protected drop() {
    const s = this.s,
      n = nearest(s.angle);
    if (Math.abs(n.d) > R.dropArc || s.travelled < 0.5) {
      this.toast('leak.closer', 'info');
      return;
    }
    s.target = n.i;
    s.scarf = { on: n.i, angle: seatAngle(n.i) };
    s.phase = 'away';
    s.pt = 0;
    s.sinceDrop = 0;
    const m = s.moods[n.i];
    this.patience =
      this.plan[n.i].patience * (1 - 0.62 * clamp(s.suspicion[n.i], 0, 1)) * (m === 'listen' ? 0.42 : m === 'warn' ? 0.72 : 1);
    this.say('leak.dropped');
    this.emit('drop', { p: s.player, i: n.i });
  }
  protected step() {
    const s = this.s;
    s.pt += STEP;
    if (s.phase === 'ready') {
      if (s.pt > 1.1) {
        s.phase = 'walk';
        s.pt = 0;
      }
      return;
    }
    if (s.phase === 'end') {
      if (s.pt > 2.3) this.next();
      return;
    }
    const bot = this.isBot(s.player),
      t = (this.runT += STEP);
    this.plan.forEach((a, i) => {
      const m = moodAt(a, t);
      if (m !== s.moods[i]) {
        s.moods[i] = m;
        if (m === 'warn') this.emit('warn', { i });
      }
    });
    if (s.phase !== 'chase') {
      if (bot) this.botWalk();
      s.sneaking = this.held;
      const want = s.sneaking ? R.sneak : R.jog;
      s.speed += (want - s.speed) * (1 - exp(-9 * STEP));
    }
    const dA = (s.speed * STEP) / R.path;
    s.angle += dA;
    s.travelled += dA;
    const n = nearest(s.angle);
    s.hint = n.i;
    s.eligible = s.phase === 'walk' && Math.abs(n.d) <= R.dropArc && s.travelled >= 0.5;
    if (s.phase === 'walk') {
      this.press();
      if (s.travelled > TAU * R.laps) this.end('laps');
      this.hud.meters = [
        { k: 'leak.notice', v: clamp(Math.max(...s.suspicion), 0, 1), tone: Math.max(...s.suspicion) > 0.6 ? 'bad' : 'info' },
        { k: 'leak.laps', v: clamp(s.travelled / (TAU * R.laps), 0, 1), tone: 'info', mark: 0.5 },
      ];
    } else if (s.phase === 'away') {
      s.sinceDrop += STEP;
      const gone = s.angle - s.scarf!.angle;
      this.hud.meters = [{ k: 'leak.lap', v: clamp(gone / TAU, 0, 1), tone: 'good' }];
      if (Math.abs(wrapAngle(s.angle - seatAngle(s.target))) < 0.5 && gone > 1)
        s.suspicion[s.target] += pressure(s.moods[s.target], s.sneaking, this.plan[s.target].keen, 0.2) * STEP;
      if (gone >= TAU - 0.12) return this.end('reclaim');
      if (s.sinceDrop > this.patience - s.suspicion[s.target] * 1.4) this.notice();
    } else if (s.phase === 'chase') {
      if (bot) {
        if (this.footT < 0 || s.pt - this.footT > { easy: 0.29, normal: 0.24, hard: 0.2 }[this.cfg.difficulty])
          this.foot(s.nextFoot);
      }
      s.speed = Math.max(R.runMin * 0.8, s.speed - 0.95 * STEP);
      if (this.cfg.assist && !bot) s.speed = Math.max(s.speed, 3.7);
      const c = s.chaser!;
      if (s.pt > R.getUp) c.angle += (this.chaseSpeed() * STEP) / R.path;
      c.gap = (s.angle - c.angle) * R.path;
      s.seatLeft = TAU - (s.angle - seatAngle(s.target));
      while (s.seatLeft < -1) s.seatLeft += TAU;
      this.hud.meters = [
        { k: 'leak.lead', v: clamp(c.gap / R.leadFull, 0, 1), tone: c.gap < 1.2 ? 'bad' : 'good' },
        { k: 'leak.home', v: clamp(1 - s.seatLeft / TAU, 0, 1), tone: 'info' },
      ];
      if (c.gap < R.tagGap) return this.end('tagged');
      if (s.seatLeft <= 0.03) this.end('seat');
    }
  }
  protected press() {
    const s = this.s;
    s.suspicion = s.suspicion.map((v, i) => {
      const d = Math.abs(wrapAngle(s.angle - seatAngle(i))),
        p = pressure(s.moods[i], s.sneaking, this.plan[i].keen, d);
      return clamp(v + (p ? p : -0.12) * STEP, 0, 1);
    });
  }
  /** The bot tiptoes past attentive friends and commits when its chosen sitter is distracted. */
  protected botWalk() {
    const s = this.s,
      a = nearest(s.angle + 0.35);
    this.held = s.phase === 'walk' && s.moods[a.i] !== 'calm';
    if (s.phase !== 'walk') {
      this.held = false;
      return;
    }
    const n = nearest(s.angle),
      done = Math.floor(s.angle / (TAU / R.sitters));
    if (
      done >= this.botPick &&
      Math.abs(n.d) < 0.14 &&
      (s.moods[n.i] === 'calm' || this.cfg.difficulty === 'easy' || s.travelled > TAU * 1.6)
    )
      this.drop();
  }
  protected notice() {
    const s = this.s;
    s.noticedAt = s.sinceDrop;
    s.phase = 'chase';
    s.pt = 0;
    this.footT = -1;
    s.speed = Math.max(s.speed, R.runMin);
    s.chaser = { angle: seatAngle(s.target) + Math.floor((s.angle - seatAngle(s.target)) / TAU) * TAU, gap: 9 };
    if (s.chaser.angle > s.angle) s.chaser.angle -= TAU;
    this.hud.scheme = 'sprint';
    this.say('leak.run');
    this.emit('notice', { i: s.target });
  }
  protected end(r: NonNullable<LeakState['result']>) {
    const s = this.s,
      S = this.stats[s.player];
    s.result = r;
    s.phase = 'end';
    s.pt = 0;
    this.hud.enabled = false;
    this.hud.meters = [];
    const lead = s.chaser ? Math.round(clamp(s.chaser.gap / R.leadFull, 0, 1) * R.leadMax) : 0,
      pts = r === 'reclaim' ? R.reclaim : r === 'seat' ? R.seat + lead : 0;
    if (r === 'seat') {
      S.seats++;
      S.lead = Math.max(S.lead, lead);
    }
    if (r === 'reclaim') S.reclaims++;
    if (r === 'tagged') {
      S.tags++;
      if ((s.noticedAt ?? 9) < 3) S.early++;
    }
    this.runScores.push(pts);
    this.award(`run${s.player}-${s.run}`, s.player, pts);
    const at = (s.noticedAt ?? 0).toFixed(1);
    this.toast(
      r === 'reclaim' ? 'leak.reclaimed' : r === 'seat' ? 'leak.home2' : r === 'tagged' ? 'leak.tagged' : 'leak.lapsOut',
      pts ? 'great' : 'bad',
      { s: at, pts },
    );
    this.say(null);
    this.emit(r, { p: s.player, i: s.target });
    if (this.botTotals.length) this.award(`bot${s.run}`, 1, this.botTotals[s.run] ?? 0);
    this.emit('roundEnd', { i: s.run });
  }
  protected next() {
    const s = this.s;
    if (this.local) {
      const np = 1 - s.player,
        nr = np === 0 ? s.run + 1 : s.run;
      if (nr < R.runs) {
        this.nextRun = nr;
        if (!this.pass(np, 'handoff.same', false)) this.begin(np, nr);
        return;
      }
    } else if (s.run + 1 < R.runs) return this.begin(s.player, s.run + 1);
    const a = this.stats[0];
    this.finish({
      scores: this.hud.scores,
      stats: this.stats,
      statKey: 'leak.stat',
      unit: 'unit.points',
      record: [...this.hud.scores],
      tip: a.early ? 'leak.tipSneak' : a.tags ? 'leak.tipSprint' : a.reclaims ? 'leak.tipGood' : 'leak.tipCalm',
    });
  }
}
