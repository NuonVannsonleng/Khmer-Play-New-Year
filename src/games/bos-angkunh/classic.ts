import type RapierNS from '@dimforge/rapier3d-compat';
import { BaseSim } from '../core/base';
import { atan2, sin } from '../core/dmath';
import { clamp, lerp, type Rng, rng } from '../core/rng';
import { type Cmd, type Difficulty, type Handoff, type PlayerStats, STEP } from '../core/types';
import { SeedWorld, type SeedState } from './physics';
import { RULES as R } from './rules';

/**
 * Two teams face each other. Each stands five angkunh side by side in one long row and throws at the other team's.
 * The team that fells more wins, and knocks the losers' knees with two angkunh, once for every one that fell.
 */
export const CLASSIC = {
  seeds: 5,
  spacing: 0.3,
  /** throws in one turn, as long as they keep hitting */ throws: 3,
  /** turns for each team, so that everybody gets to throw in a big one */ turns: 4,
  /** if it is level then, they go on, at most this much longer */ most: 2,
  aimTime: 14,
  /** the far side is this frame turned half round about the middle: z becomes TURN - z */ turn: 1,
} as const;
/** how far the hand drifts while aiming */
const SWAY: Record<Difficulty, number> = { easy: 0.03, normal: 0.05, hard: 0.065 };
const ERR: Record<Difficulty, number> = { easy: 0.17, normal: 0.11, hard: 0.07 };
type Phase = 'survey' | 'aim' | 'flick' | 'roll' | 'judge' | 'gather' | 'knock' | 'rest';
export interface BosClassicState {
  phase: Phase;
  pt: number;
  /** who throws, and for which team */ player: number;
  side: 0 | 1;
  yaw: number;
  power: number;
  charging: boolean;
  /** lane 0 is the row team 0 throws at, lane 1 the row team 1 throws at; both in the thrower's own frame */
  targets: (SeedState & { lane: number; index: number; down: boolean })[];
  shot: (SeedState & { live: boolean }) | null;
  shotId: number;
  practice: false;
  standing: [number, number];
  /** felled by each team */ felled: [number, number];
  deflect: { x: number; z: number } | null;
  downNow: number;
  look: boolean;
  /** throws still to come this turn */ left: number;
  /** the forfeit: who gives it, how many knocks, how many given, seconds since the last */
  winner: number;
  knocks: number;
  given: number;
  since: number;
}
const zero = (): SeedState => ({ x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 });
/** One long straight row. */
export const line = (n: number = CLASSIC.seeds) =>
  Array.from({ length: n }, (_, i) => ({ x: (i - (n - 1) / 2) * CLASSIC.spacing, z: R.rowZ as number }));

export class BosClassicSim extends BaseSim<BosClassicState> {
  readonly classic = true;
  private ws: SeedWorld[] = [];
  private s!: BosClassicState;
  private bot!: Rng;
  private stats: PlayerStats[] = [];
  private teams: [number[], number[]] = [[], []];
  private next = [0, 0];
  private turns = [0, 0];
  private held = { l: false, r: false, act: false };
  private dir = 1;
  private base = 0;
  private steady = false;
  private quietFor = 0;
  private late = false;
  private sets = 0;
  /** a big team stands more seeds: one for everybody */ readonly seeds: number;
  private rounds: number;
  private plan = { yaw: 0, power: 0.7 };
  private search: Generator<void, { yaw: number; power: number }> | null = null;
  constructor(
    c: ConstructorParameters<typeof BaseSim>[0],
    private lib: typeof RapierNS,
  ) {
    super(c);
    const big = Math.max(...[0, 1].map((t) => c.players.filter((p) => p.team === t).length));
    this.seeds = clamp(big, CLASSIC.seeds, 10);
    this.rounds = Math.max(CLASSIC.turns, Math.ceil(big / 2) + 2);
    this.init();
  }
  snapshot() {
    return this.s;
  }
  team(i: number): 0 | 1 {
    return this.cfg.players[i].team;
  }
  members(t: number) {
    return this.teams[t];
  }
  protected init() {
    this.search?.return(this.plan);
    this.search = null;
    this.ws.forEach((w) => w.dispose());
    this.ws = [0, 1].map((l) => {
      const w = new SeedWorld(this.lib);
      w.plant(l, line(this.seeds));
      return w;
    });
    this.bot = rng(this.cfg.seed, 'bot');
    this.stats = this.cfg.players.map(() => ({ seeds: 0, shots: 0, miss: 0, best: 0, late: 0 }));
    this.teams = [0, 1].map((t) => this.cfg.players.map((_, i) => i).filter((i) => this.team(i) === t)) as [number[], number[]];
    this.next = [0, 0];
    this.turns = [0, 0];
    this.sets = 0;
    this.hud.rounds = this.rounds;
    if (this.big) this.hud.teams = [0, 0];
    this.hud.roundUnit = 'hud.turn';
    this.s = {
      phase: 'survey',
      pt: 0,
      player: 0,
      side: 0,
      yaw: 0,
      power: 0,
      charging: false,
      targets: [],
      shot: null,
      shotId: 0,
      practice: false,
      standing: [this.seeds, this.seeds],
      felled: [0, 0],
      deflect: null,
      downNow: 0,
      look: false,
      left: CLASSIC.throws,
      winner: -1,
      knocks: 0,
      given: 0,
      since: 0,
    };
    this.sync();
    this.survey(this.teams[0][0]);
  }
  private get w() {
    return this.ws[this.s.side];
  }
  private sync() {
    const s = this.s;
    let n = 0;
    s.targets = this.ws.flatMap((w, lane) =>
      w.targets.map((t) => ({
        ...SeedWorld.read(t.body, s.targets[n++] ?? zero()),
        lane,
        index: t.index,
        down: t.down,
      })),
    );
    s.standing = this.ws.map((w) => w.targets.filter((t) => !t.down).length) as [number, number];
    const b = this.w.shots.at(-1);
    s.shot = b ? { ...SeedWorld.read(b, s.shot ?? zero()), live: s.phase === 'roll' } : null;
  }
  private go(p: Phase) {
    this.s.phase = p;
    this.s.pt = 0;
    this.hud.enabled = p === 'aim' && !this.isBot(this.s.player);
    this.hud.time = null;
  }
  private survey(player: number) {
    const s = this.s;
    this.ws.forEach((w) => w.clearShots());
    s.player = player;
    s.side = this.team(player);
    Object.assign(s, { deflect: null, downNow: 0, yaw: 0, power: 0, charging: false, look: false });
    this.base = 0;
    this.late = false;
    this.steady = false;
    this.held = { l: false, r: false, act: false };
    this.hud.turn = player;
    this.hud.round = Math.min(this.rounds, this.turns[s.side] + 1);
    this.hud.scheme = 'flick';
    this.sync();
    this.go('survey');
    this.say(this.isBot(player) ? 'bos.botAims' : 'bos.c.aim');
    this.search?.return(this.plan);
    this.search = this.isBot(player) ? this.think() : null;
  }
  /* ---- a friend who plays by itself ---- */
  private guess() {
    const up = this.w.targets.filter((t) => !t.down);
    if (!up.length) return { yaw: 0, power: 0.7 };
    const t = this.bot.pick(up);
    return {
      yaw: atan2(t.home.x + this.bot.range(-0.08, 0.08), R.throwZ - 0.5 - t.home.z),
      power: this.bot.range(0.55, 0.95),
    };
  }
  /** Try a few throws in the head, keep the best, then add the wobble a hand has. */
  private *think(): Generator<void, { yaw: number; power: number }> {
    const d = this.cfg.difficulty,
      tries = { easy: 1, normal: 2, hard: 4 }[d],
      spots = this.w.targets.filter((t) => !t.down).map((t) => t.home);
    let best = this.guess(),
      most = -1;
    for (let i = 0; i < tries; i++) {
      const c = i ? this.guess() : best,
        w = new SeedWorld(this.lib);
      let n = 0;
      try {
        w.plant(0, spots);
        w.flick(0, c.yaw, lerp(R.vMin, R.vMax, c.power));
        for (let k = 0; k < 75; k++) {
          w.step();
          if (k % 12 === 11) yield;
        }
        n = w.targets.filter((t) => w.fallen(t)).length;
      } finally {
        w.dispose();
      }
      if (n > most) {
        most = n;
        best = c;
      }
    }
    return {
      yaw: clamp(best.yaw + this.bot.range(-1, 1) * ERR[d], -R.yawMax, R.yawMax),
      power: clamp(best.power + this.bot.range(-0.1, 0.1), 0.2, 1),
    };
  }
  private ponder() {
    const r = this.search?.next();
    if (r?.done) {
      this.plan = r.value;
      this.search = null;
    }
  }
  /* ---- playing ---- */
  protected onReady(h: Handoff) {
    if (this.s.winner >= 0) this.gather(h.to);
    else this.survey(h.to);
  }
  protected onInput(p: number, c: Cmd) {
    const s = this.s,
      H = this.held;
    if (p !== this.hud.turn || this.isBot(p)) return;
    if (s.phase === 'knock') {
      if (c.t === 'down' && c.k === 'act' && s.since > 0.32) this.knock();
      return;
    }
    if (c.t === 'down' || c.t === 'up') {
      const on = c.t === 'down';
      if (c.k === 'left') H.l = on;
      if (c.k === 'right') H.r = on;
      if (c.k === 'act') H.act = on;
    }
    if (s.phase !== 'aim') return;
    if (c.t === 'down' && c.k === 'act') {
      s.charging = true;
      s.power = 0;
      this.dir = 1;
    } else if (c.t === 'down' && (c.k === 'alt' || c.k === 'down')) {
      s.charging = false;
      s.power = 0;
    } else if (c.t === 'up' && c.k === 'act' && s.charging) {
      if (s.power > 0.05) this.shoot();
      else s.charging = false;
    } else if (c.t === 'set') {
      if (c.name === 'look') s.look = c.v > 0;
      // the sliders are for people who cannot chase a moving line
      if (c.name === 'yaw') {
        this.base = clamp(c.v, -R.yawMax, R.yawMax);
        this.steady = true;
      }
      if (c.name === 'power') s.power = clamp(c.v, 0, 1);
      if (c.name === 'throw') {
        if (s.power < 0.05) s.power = 0.6;
        this.shoot();
      }
    } else if (c.t === 'drag') {
      if (c.phase === 'cancel' || (c.phase === 'end' && c.x < 0.22)) {
        s.charging = false;
        s.power = 0;
        return;
      }
      s.charging = c.x > 0.1;
      s.power = clamp((c.x - 0.1) / 1.7, 0, 1);
      this.base = clamp(-c.y * 0.2, -R.yawMax, R.yawMax);
      if (c.phase === 'end') this.shoot();
    }
  }
  private shoot() {
    this.s.charging = false;
    this.s.look = false;
    this.go('flick');
    this.emit('windup', { p: this.s.player });
  }
  protected step() {
    const s = this.s,
      H = this.held;
    s.pt += STEP;
    s.since += STEP;
    switch (s.phase) {
      case 'survey':
        if (this.search) this.ponder();
        if (s.pt > (this.tick < 90 ? 1.3 : 0.9)) {
          while (this.search) this.ponder();
          this.go('aim');
        }
        break;
      case 'aim':
        if (this.isBot(s.player)) {
          const k = clamp((s.pt - 0.2) / 0.7, 0, 1);
          s.yaw = this.plan.yaw * k;
          s.power = this.plan.power * k;
          s.charging = k > 0;
          if (s.pt > 1.1) this.shoot();
          break;
        }
        this.hud.time = Math.max(0, CLASSIC.aimTime - s.pt);
        this.base = clamp(this.base + ((H.r ? 1 : 0) - (H.l ? 1 : 0)) * 0.26 * STEP, -R.yawMax, R.yawMax);
        {
          const a = this.steady ? 0 : SWAY[this.cfg.difficulty] * (this.cfg.assist ? 0.4 : 1);
          s.yaw = clamp(this.base + a * sin(s.pt * 2.3) * clamp(s.pt / 0.8, 0, 1), -R.yawMax, R.yawMax);
        }
        if (s.charging && H.act) {
          s.power += this.dir * 0.72 * STEP;
          if (s.power >= 1) {
            s.power = 1;
            this.dir = -1;
          }
          if (s.power <= 0.06) this.dir = 1;
        }
        if (s.pt > CLASSIC.aimTime) {
          // nobody threw: the turn goes over
          this.late = true;
          this.stats[s.player].late++;
          this.judge();
        }
        break;
      case 'flick':
        if (s.pt < 0.1) break;
        this.w.flick(0, s.yaw, lerp(R.vMin, R.vMax, s.power));
        s.shotId++;
        this.stats[s.player].shots++;
        this.quietFor = 0;
        this.go('roll');
        this.emit('launch', { p: s.player, v: s.power });
        break;
      case 'roll':
        this.roll();
        break;
      case 'judge':
        if (s.pt > 1.35) this.after();
        break;
      case 'gather':
        if (s.pt > 2) {
          this.go('knock');
          s.since = 0;
          this.hud.scheme = 'knock';
          this.hud.enabled = !this.isBot(this.hud.turn);
        }
        break;
      case 'knock':
        // it also goes on by itself, so a friend who looks away keeps nobody waiting
        if (s.since > (this.isBot(this.hud.turn) ? 0.75 : 2.2)) this.knock();
        break;
      case 'rest':
        if (s.pt > 1.3) this.end();
    }
  }
  private roll() {
    const s = this.s,
      hits = this.w.step();
    let knock = 0,
      skip = 0;
    for (const [a, b] of hits) {
      if (a === 'shot' || b === 'shot') {
        const o = a === 'shot' ? b : a;
        if (o === 'ground') skip++;
        else if (o) {
          knock++;
          if (!s.deflect) {
            const p = this.w.shots.at(-1)!.translation();
            s.deflect = { x: p.x, z: p.z };
          }
        }
      } else if (a.startsWith('t') && b.startsWith('t')) knock++;
    }
    const at = { x: s.shot?.x, z: s.shot?.z, i: s.side };
    if (knock) this.emit('knock', { v: Math.min(1, knock / 2), ...at });
    if (skip && s.pt < 1.2) this.emit('skip', at);
    for (const t of this.w.targets)
      if (!t.down && this.w.fallen(t)) {
        t.down = true;
        s.downNow++;
        s.felled[s.side]++;
        this.stats[s.player].seeds++;
        this.emit('tip', { i: t.index, x: t.home.x, z: t.home.z, flag: true });
        // everyone in the team has what the team has
        for (const m of this.teams[s.side]) this.award(`${this.sets}-${s.side}-${t.index}-${m}`, m, 1);
        if (this.big) this.hud.teams = [0, 1].map((k) => this.hud.scores[this.teams[k][0]] ?? 0) as [number, number];
      }
    this.sync();
    this.quietFor = this.w.quiet() ? this.quietFor + STEP : 0;
    if (this.quietFor > 0.2 || s.pt > R.maxShot) this.judge();
  }
  /** Nothing is decided until every seed has stopped moving. */
  private judge() {
    const s = this.s,
      S = this.stats[s.player];
    s.left--;
    if (s.downNow) {
      S.best = Math.max(S.best, s.downNow);
      const all = !s.standing[s.side];
      this.toast(all ? 'bos.cleared' : s.left ? 'bos.c.again' : 'bos.c.down', s.downNow > 1 || all ? 'great' : 'good', {
        n: s.downNow,
      });
      if (all) this.emit('clear', { p: s.player });
    } else {
      S.miss++;
      s.left = 0;
      this.toast(this.late ? 'bos.c.late' : 'bos.c.miss', 'info');
    }
    this.go('judge');
    this.say(null);
  }
  private after() {
    const s = this.s,
      side = s.side;
    this.next[side]++;
    if (s.left > 0 && s.standing[side] > 0) return this.hand(side);
    this.turns[side]++;
    s.left = CLASSIC.throws;
    const [a, b] = s.felled,
      level = this.turns[0] === this.turns[1],
      n = this.turns[0];
    if (level) this.emit('roundEnd', { i: n - 1 });
    // both rows are down: stand them up again until somebody is ahead
    if (level && a === b && s.standing.includes(0) && n < this.rounds + CLASSIC.most) {
      this.sets++;
      this.ws.forEach((w, l) => {
        w.clear();
        w.plant(l, line(this.seeds));
      });
      this.sync();
      this.toast('bos.c.more', 'info');
      return this.hand(1 - side);
    }
    if (level && (s.standing.includes(0) || (n >= this.rounds && a !== b) || n >= this.rounds + CLASSIC.most))
      return this.decide();
    this.hand(1 - side);
  }
  /** the next friend of a team steps up */
  private hand(side: number) {
    const list = this.teams[side],
      to = list[this.next[side] % list.length];
    if (to === this.s.player || !this.pass(to, 'handoff.bos', false)) this.survey(to);
  }
  private decide() {
    const s = this.s,
      [a, b] = s.felled;
    if (a === b) return this.end();
    s.winner = a > b ? 0 : 1;
    s.knocks = Math.max(a, b);
    // whoever felled the most in the winning team gives the knocks
    const to = [...this.teams[s.winner]].sort((p, q) => this.stats[q].seeds - this.stats[p].seeds)[0];
    if (to === s.player || !this.pass(to, 'handoff.bosKnock', false)) this.gather(to);
  }
  private gather(player: number) {
    const s = this.s;
    this.ws.forEach((w) => w.clearShots());
    this.sync();
    s.player = player;
    s.side = this.team(player);
    this.hud.turn = player;
    this.hud.scheme = 'none';
    this.go('gather');
    this.say(this.isBot(player) ? 'bos.c.theyKnock' : 'bos.c.youKnock', { n: s.knocks });
    this.emit('gather', { p: player, v: s.knocks });
  }
  private knock() {
    const s = this.s;
    if (s.given >= s.knocks) return;
    s.given++;
    s.since = 0;
    this.emit('chous', { p: s.player, i: s.given, v: 0.8 });
    this.toast('bos.c.count', s.given === s.knocks ? 'great' : 'good', { n: s.given });
    if (s.given === s.knocks) {
      this.say(null);
      this.hud.scheme = 'none';
      this.go('rest');
    }
  }
  private end() {
    const a = this.stats[this.cfg.players.findIndex((p) => p.kind === 'human')] ?? this.stats[0];
    const own = this.stats.map((x) => x.seeds);
    this.finish({
      // the card shows what each team has, and beside each name what that person knocked down
      scores: own,
      stats: this.stats,
      statKey: 'bos.c.stat',
      unit: 'unit.seeds',
      record: [...own],
      side: this.s.winner,
      tip: a.best > 1 ? 'bos.c.tipGood' : a.miss > 1 ? 'bos.c.tipMiss' : 'bos.c.tipChain',
    });
  }
  dispose() {
    super.dispose();
    this.search?.return(this.plan);
    this.search = null;
    this.ws.forEach((w) => w.dispose());
  }
}
