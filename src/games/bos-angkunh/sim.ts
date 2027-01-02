import { atan2, hypot } from '../core/dmath';
import type RapierNS from '@dimforge/rapier3d-compat';
import { BaseSim } from '../core/base';
import { clamp, lerp, type Rng, rng } from '../core/rng';
import { type Cmd, type Difficulty, type Handoff, type PlayerStats, STEP } from '../core/types';
import { RULES as R, layout, pointsFor } from './rules';
import { SeedWorld, type SeedState } from './physics';

type Phase = 'survey' | 'aim' | 'flick' | 'roll' | 'judge';
export interface BosState {
  phase: Phase;
  pt: number;
  player: number;
  yaw: number;
  power: number;
  charging: boolean;
  targets: (SeedState & { lane: number; index: number; down: boolean })[];
  shot: (SeedState & { live: boolean }) | null;
  shotId: number;
  practice: boolean;
  standing: [number, number];
  deflect: { x: number; z: number } | null;
  downNow: number;
  /** the quick look from above */ look: boolean;
}
const ERR: Record<Difficulty, [number, number]> = { easy: [0.05, 0.2], normal: [0.026, 0.12], hard: [0.012, 0.06] };
const zero = (): SeedState => ({ x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 });

export class BosSim extends BaseSim<BosState> {
  private w!: SeedWorld;
  private s!: BosState;
  private bot!: Rng;
  private stats: PlayerStats[] = [];
  private used: [number, number] = [0, 0];
  private held = { l: false, r: false, act: false };
  private dir = 1;
  private chain = 0;
  private quietFor = 0;
  private plan = { yaw: 0, power: 0.6 };
  private practiceShots = 0;
  private search: Generator<void, { yaw: number; power: number }> | null = null;
  constructor(
    c: ConstructorParameters<typeof BaseSim>[0],
    private lib: typeof RapierNS,
  ) {
    super(c);
    this.init();
  }
  snapshot() {
    return this.s;
  }
  /** centre line of the seeds a player throws at */
  laneX(player: number) {
    return R.laneX[player];
  }
  private laneOf(player: number) {
    return this.s.practice ? 0 : player;
  }
  protected init() {
    this.search?.return(this.plan);
    this.search = null;
    this.w?.dispose();
    this.w = new SeedWorld(this.lib);
    this.bot = rng(this.cfg.seed, 'bot');
    this.stats = [0, 1].map(() => ({ seeds: 0, chain: 0, shots: 0, clear: 0, left: 0, right: 0, weak: 0 }));
    this.used = [0, 0];
    this.practiceShots = 0;
    this.hud.rounds = R.attempts;
    this.hud.roundUnit = 'hud.attempt';
    this.s = {
      phase: 'survey',
      pt: 0,
      player: 0,
      yaw: 0,
      power: 0,
      charging: false,
      targets: [],
      shot: null,
      shotId: 0,
      practice: this.cfg.practice,
      standing: [0, 0],
      deflect: null,
      downNow: 0,
      look: false,
    };
    this.setup(this.cfg.practice);
    this.go('survey', 0);
  }
  private setup(practice: boolean) {
    this.w.clear();
    this.s.practice = practice;
    if (practice) this.w.plant(0, layout(R.practiceSeeds, R.laneX[0]));
    else for (const l of [0, 1]) this.w.plant(l, layout(R.seeds, R.laneX[l]));
    this.sync();
  }
  private sync() {
    const s = this.s;
    s.targets = this.w.targets.map((t, i) => ({
      ...SeedWorld.read(t.body, s.targets[i] ?? zero()),
      lane: t.lane,
      index: t.index,
      down: t.down,
    }));
    s.standing = [0, 1].map((l) => this.w.targets.filter((t) => t.lane === l && !t.down).length) as [number, number];
    const b = this.w.shots[this.w.shots.length - 1];
    s.shot = b ? { ...SeedWorld.read(b, s.shot ?? zero()), live: s.phase === 'roll' } : null;
  }
  private go(p: Phase, player = this.s.player) {
    const s = this.s;
    s.phase = p;
    s.pt = 0;
    s.player = player;
    this.hud.turn = player;
    this.hud.practice = s.practice;
    this.hud.round = Math.min(R.attempts, this.used[player] + 1);
    const bot = this.isBot(player);
    this.hud.scheme = 'flick';
    this.hud.enabled = p === 'aim' && !bot;
    this.hud.time = null;
    if (p === 'survey') {
      this.w.clearShots();
      this.sync();
      s.deflect = null;
      s.downNow = 0;
      s.yaw = 0;
      s.power = 0;
      s.charging = false;
      this.held = { l: false, r: false, act: false };
      this.say(s.practice ? 'bos.practice' : bot ? 'bos.botAims' : 'bos.aim');
    }
    if (p === 'survey' && bot) {
      this.search?.return(this.plan);
      this.search = this.think();
    }
    if (p === 'aim' && bot) while (this.search) this.ponder();
  }
  /** Look for the seed whose neighbours also stand, aim slightly off centre, then add the same kind of wobble a hand has. */
  private *think(): Generator<void, { yaw: number; power: number }> {
    const base = this.guess(),
      tries = { easy: 0, normal: 4, hard: 8 }[this.cfg.difficulty];
    if (!tries) return base;
    const lane = this.laneOf(this.s.player),
      left = this.w.targets.filter((t) => t.lane === lane && !t.down),
      spots = left.map((t) => t.home);
    let best = base,
      bn = -99;
    for (let i = 0; i < tries; i++) {
      const c = i ? this.guess(0.3) : base;
      c.power = i ? this.bot.range(0.5, 1) : c.power;
      const w = new SeedWorld(this.lib);
      let n = 0;
      try {
        w.plant(lane, spots);
        w.flick(this.laneX(this.s.player), c.yaw, lerp(R.vMin, R.vMax, c.power));
        for (let k = 0; k < 75; k++) {
          w.step();
          if (k % 12 === 11) yield;
        }
        n = w.targets.filter((t) => w.fallen(t)).length;
      } finally {
        w.dispose();
      }
      if (n > bn) {
        bn = n;
        best = c;
      }
    }
    const e = ERR[this.cfg.difficulty];
    return {
      yaw: clamp(best.yaw + this.bot.range(-1, 1) * e[0], -R.yawMax, R.yawMax),
      power: clamp(best.power + this.bot.range(-1, 1) * e[1] * 0.5, 0.2, 1),
    };
  }
  /** A slice of planning per tick, inside the pause before the bot aims, so no frame has to wait for it. */
  private ponder() {
    const r = this.search?.next();
    if (r?.done) {
      this.plan = r.value;
      this.search = null;
    }
  }
  private guess(wide = 0) {
    const d = this.cfg.difficulty,
      live = this.w.targets.filter((t) => t.lane === this.laneOf(this.s.player) && !t.down);
    if (!live.length) return { yaw: 0, power: 0.6 };
    const scored = live
      .map((t) => ({
        t,
        n:
          live.filter((o) => o !== t && hypot(o.home.x - t.home.x, o.home.z - t.home.z) < R.spacing * 1.25).length +
          this.bot() * (d === 'easy' ? 2 : 0.5),
      }))
      .sort((a, b) => b.n - a.n)[0].t;
    const off = this.bot.sign() * (d === 'easy' ? 0 : wide ? this.bot.range(0, 0.16) : 0.05);
    const yaw =
      atan2(scored.home.x + off - this.laneX(this.s.player), R.throwZ - 0.5 - scored.home.z) + this.bot.range(-1, 1) * ERR[d][0];
    return { yaw: clamp(yaw, -R.yawMax, R.yawMax), power: clamp(0.74 + this.bot.range(-1, 1) * ERR[d][1], 0.2, 1) };
  }
  protected onReady(h: Handoff) {
    this.go('survey', h.to);
  }
  protected onInput(p: number, c: Cmd) {
    const s = this.s,
      H = this.held;
    if (p !== s.player || this.isBot(p)) return;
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
      if (c.name === 'yaw') s.yaw = clamp(c.v, -R.yawMax, R.yawMax);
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
      s.yaw = clamp(-c.y * 0.2, -R.yawMax, R.yawMax);
      if (c.phase === 'end') this.shoot();
    }
  }
  private shoot() {
    const s = this.s;
    s.charging = false;
    s.look = false;
    this.go('flick');
    this.emit('windup', { p: s.player });
  }
  protected step() {
    const s = this.s,
      H = this.held;
    s.pt += STEP;
    if (s.phase === 'survey') {
      if (this.search) this.ponder();
      if (s.pt > (s.practice || this.tick < 90 ? 1.3 : 0.9)) this.go('aim');
    } else if (s.phase === 'aim') {
      if (this.isBot(s.player)) {
        const k = clamp((s.pt - 0.3) / 0.8, 0, 1);
        s.yaw = this.plan.yaw * k;
        s.power = this.plan.power * k;
        s.charging = k > 0;
        if (s.pt > 1.35) this.shoot();
      } else {
        if (!s.practice) this.hud.time = Math.max(0, R.aimTime - s.pt);
        s.yaw = clamp(s.yaw + ((H.r ? 1 : 0) - (H.l ? 1 : 0)) * 0.24 * STEP, -R.yawMax, R.yawMax);
        if (s.charging && H.act) {
          s.power += this.dir * 0.72 * STEP;
          if (s.power >= 1) {
            s.power = 1;
            this.dir = -1;
          }
          if (s.power <= 0.06) this.dir = 1;
        }
        if (!s.practice && s.pt > R.aimTime) {
          if (s.power < 0.2) s.power = 0.6;
          this.shoot();
        }
      }
    } else if (s.phase === 'flick') {
      if (s.pt >= 0.1) {
        this.w.flick(s.practice ? R.laneX[0] : this.laneX(s.player), s.yaw, lerp(R.vMin, R.vMax, s.power));
        s.shotId++;
        if (!s.practice) {
          this.used[s.player]++;
          this.stats[s.player].shots++;
        }
        this.chain = 0;
        this.quietFor = 0;
        s.phase = 'roll';
        s.pt = 0;
        this.hud.enabled = false;
        this.emit('launch', { p: s.player, v: s.power });
      }
    } else if (s.phase === 'roll') this.roll();
    else if (s.phase === 'judge' && s.pt > 1.5) this.after();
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
            const p = this.w.shots[this.w.shots.length - 1].translation();
            s.deflect = { x: p.x, z: p.z };
          }
        }
      } else if (a.startsWith('t') && b.startsWith('t')) knock++;
    }
    if (knock) this.emit('knock', { v: Math.min(1, knock / 2), x: s.shot?.x, z: s.shot?.z });
    if (skip && s.pt < 1.2) this.emit('skip', { x: s.shot?.x, z: s.shot?.z });
    for (const t of this.w.targets)
      if (!t.down && this.w.fallen(t)) {
        t.down = true;
        const own = s.practice || t.lane === this.laneOf(s.player);
        this.emit('tip', { i: t.index, x: t.home.x, z: t.home.z, flag: own });
        if (own) {
          s.downNow++;
          if (!s.practice) {
            this.award(`seed-${t.lane}-${t.index}`, s.player, pointsFor(this.chain));
            this.stats[s.player].seeds++;
            this.chain++;
            this.stats[s.player].chain = Math.max(this.stats[s.player].chain, this.chain);
          }
        }
      }
    this.sync();
    this.quietFor = this.w.quiet() ? this.quietFor + STEP : 0;
    if (this.quietFor > 0.2 || s.pt > R.maxShot) this.judge();
  }
  private judge() {
    const s = this.s,
      lane = s.practice ? 0 : s.player,
      n = s.downNow,
      S = this.stats[s.player],
      left = s.standing[lane];
    if (!s.practice && left === 0 && !S.clear) {
      S.clear = 1;
      this.emit('clear', { p: s.player });
    }
    if (n) this.toast(left === 0 ? 'bos.cleared' : n > 1 ? 'bos.chain' : 'bos.one', n > 1 || !left ? 'great' : 'good', { n });
    else {
      const weak = s.power < 0.25,
        side = (s.shot?.x ?? 0) > R.laneX[lane];
      if (weak) S.weak++;
      else if (side) S.right++;
      else S.left++;
      this.toast(weak ? 'bos.weak' : side ? 'bos.right' : 'bos.left', 'info');
    }
    this.go('judge');
    this.say(null);
  }
  private after() {
    const s = this.s;
    if (s.practice) {
      this.practiceShots++;
      if (this.practiceShots < 2 && s.standing[0] > 0) return this.go('survey');
      this.setup(false);
      this.emit('practiceEnd');
      return this.go('survey', 0);
    }
    const cleared = s.standing.map((n) => n === 0),
      equal = this.used[0] === this.used[1];
    if (equal && (cleared[0] || cleared[1] || this.used[0] >= R.attempts)) {
      const a = this.stats[0];
      this.emit('roundEnd', { i: 0 });
      this.finish({
        scores: this.hud.scores,
        stats: this.stats,
        statKey: 'bos.stat',
        unit: 'unit.points',
        record: [...this.hud.scores],
        tip: a.chain > 2 ? 'bos.tipGood' : a.weak ? 'bos.tipWeak' : a.left + a.right > 1 ? 'bos.tipAim' : 'bos.tipChain',
      });
      return;
    }
    if (equal) this.emit('roundEnd', { i: this.used[0] - 1 });
    const nx = 1 - s.player;
    if (!this.pass(nx, 'handoff.bos', false)) this.go('survey', nx);
  }
  dispose() {
    super.dispose();
    this.search?.return(this.plan);
    this.search = null;
    this.w.dispose();
  }
}
