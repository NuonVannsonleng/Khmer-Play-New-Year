import { atan2, cos, hypot, sin } from '../core/dmath';
import { BaseSim } from '../core/base';
import { SKILL } from '../core/fest';
import { clamp, type Rng, rng, wrapAngle } from '../core/rng';
import { type Cmd, type Handoff, type MatchConfig, type PlayerStats, STEP } from '../core/types';

/** Blindfolded and spun round three times, you follow the voices to a clay pot and have three swings to break it. */
export const KAOM = {
  swings: 3,
  /** ours */ pots: 2,
  time: 40,
  turn: 1.9,
  walk: 1.05,
  /** where the stick lands */ stick: 0.95,
  hit: 0.34,
  /** friends judge by eye: how far off they already shout "hit" */ eye: { easy: 0.3, normal: 0.52, hard: 0.62 },
  /** seconds between two calls */ call: 1.05,
  field: 3.1,
} as const;
/** what the friends shout */
export const CALLS = ['left', 'right', 'forward', 'back', 'hit'] as const;
export interface KaomState {
  phase: 'spin' | 'walk' | 'swing' | 'over';
  pt: number;
  player: number;
  time: number;
  x: number;
  z: number;
  yaw: number;
  moving: number;
  pot: { x: number; z: number; broken: boolean };
  left: number;
  call: number;
  callAt: number;
  /** how far off the last swing was */ miss: number;
  calls: number;
}
export class KaomSim extends BaseSim<KaomState> {
  private s!: KaomState;
  private env!: Rng;
  private bot!: Rng;
  private stats: PlayerStats[] = [];
  private near: number[] = [];
  private keys = { left: false, right: false, up: false, down: false, ax: 0, ay: 0 };
  private plan = { call: 0, wait: 0, err: 0 };
  constructor(c: MatchConfig) {
    super(c);
    this.init();
  }
  snapshot() {
    return this.s;
  }
  get eyes() {
    return this.s.player;
  }
  protected init() {
    this.env = rng(this.cfg.seed, 'pot');
    this.bot = rng(this.cfg.seed, 'pot-bot');
    this.stats = this.cfg.players.map(() => ({ broken: 0, swings: 0 }));
    this.near = this.cfg.players.map(() => 9);
    this.hud.rounds = KAOM.pots;
    this.hud.roundUnit = 'hud.pot';
    this.begin(0, 1);
  }
  private begin(player: number, round: number) {
    const a = this.env.range(-0.75, 0.75);
    this.s = {
      phase: 'spin',
      pt: 0,
      player,
      time: KAOM.time,
      x: 0,
      z: 1.9,
      // after the turning you face somewhere else entirely
      yaw: Math.PI + this.env.sign() * this.env.range(1.1, 2.6),
      moving: 0,
      pot: { x: sin(a) * 2.6, z: 1.9 - cos(a) * 3.3, broken: false },
      left: KAOM.swings,
      call: -1,
      callAt: 0,
      miss: 9,
      calls: 0,
    };
    this.keys = { left: false, right: false, up: false, down: false, ax: 0, ay: 0 };
    this.plan = { call: -1, wait: 0, err: 0 };
    Object.assign(this.hud, {
      turn: player,
      round,
      scheme: 'blind',
      enabled: false,
      time: KAOM.time,
      extra: { blind: 0, call: '', left: KAOM.swings },
    });
    this.say('kaom.spin');
    this.emit('spin', { p: player });
  }
  protected onReady(h: Handoff) {
    this.begin(h.to, this.hud.round + (h.to === 0 ? 1 : 0));
  }
  protected onInput(p: number, c: Cmd) {
    const s = this.s;
    if (p !== s.player || this.isBot(p)) return;
    if (c.t === 'axis') {
      this.keys.ax = clamp(c.x, -1, 1);
      this.keys.ay = clamp(c.y, -1, 1);
    }
    if (c.t !== 'down' && c.t !== 'up') return;
    if (c.k !== 'act' && c.k !== 'alt') this.keys[c.k] = c.t === 'down';
    if (c.t === 'down' && c.k === 'act' && s.phase === 'walk') this.swing();
  }
  /** The end of the stick. */
  tip(s = this.s): [number, number] {
    return [s.x + sin(s.yaw) * KAOM.stick, s.z + cos(s.yaw) * KAOM.stick];
  }
  private swing() {
    const s = this.s,
      [x, z] = this.tip();
    s.phase = 'swing';
    s.pt = 0;
    s.left--;
    s.miss = hypot(x - s.pot.x, z - s.pot.z);
    this.stats[s.player].swings++;
    this.near[s.player] = Math.min(this.near[s.player], s.miss);
    this.hud.enabled = false;
    this.hud.extra = { blind: 1, call: '', left: s.left };
    this.emit('swing', { p: s.player });
  }
  /** What an honest friend would shout right now. */
  private advice() {
    const s = this.s,
      [tx, tz] = this.tip(),
      d = hypot(s.pot.x - s.x, s.pot.z - s.z),
      e = wrapAngle(atan2(s.pot.x - s.x, s.pot.z - s.z) - s.yaw);
    if (hypot(tx - s.pot.x, tz - s.pot.z) < KAOM.eye[this.cfg.difficulty]) return 4;
    if (Math.abs(e) > (d < 1.5 ? 0.26 : 0.3)) return e > 0 ? 0 : 1;
    return d > KAOM.stick ? 2 : 3;
  }
  protected step() {
    const s = this.s,
      me = s.player,
      k = this.keys,
      q = SKILL[this.cfg.difficulty];
    s.pt += STEP;
    if (s.phase === 'spin') {
      if (s.pt > 2.6) {
        s.phase = 'walk';
        s.pt = 0;
        s.callAt = 0.2;
        this.hud.enabled = !this.isBot(me);
        this.hud.extra = { blind: 1, call: '', left: s.left };
        this.say('kaom.listen');
        this.emit('call');
      }
      return;
    }
    if (s.phase === 'over') {
      if (s.pt > 2.3) this.next();
      return;
    }
    if (s.phase === 'swing') {
      if (s.pt - STEP < 0.3 && s.pt >= 0.3) {
        const hit = s.miss < KAOM.hit + (this.cfg.assist ? 0.14 : 0);
        if (hit) {
          s.pot.broken = true;
          this.stats[me].broken++;
          this.award(`pot${this.hud.round}-${me}`, me, s.left + 1);
          this.toast('kaom.hit', 'great', { n: s.left + 1 });
          this.emit('smash', { p: me, x: s.pot.x, z: s.pot.z });
          this.end();
        } else {
          this.toast(s.miss < 0.75 ? 'kaom.close' : 'kaom.miss', 'bad');
          this.emit('whiff', { p: me });
        }
      } else if (s.pt > 1.1) {
        if (!s.left) return this.end();
        s.phase = 'walk';
        s.pt = 0;
        s.callAt = 0.3;
        this.hud.enabled = !this.isBot(me);
      }
      return;
    }
    s.time = Math.max(0, s.time - STEP);
    this.hud.time = s.time;
    if (!s.time) {
      this.toast('kaom.late', 'bad');
      return this.end();
    }
    s.callAt -= STEP;
    if (s.callAt <= 0) {
      s.callAt = KAOM.call;
      const a = this.advice();
      // in the noise a friend now and then shouts the wrong side
      s.call = a < 2 && !this.cfg.assist && this.env() < q.slip * 0.8 ? 1 - a : a;
      s.calls++;
      this.hud.extra = { blind: 1, call: CALLS[s.call], left: s.left };
      this.emit('voice', { i: s.call, p: me });
      this.plan.call = s.call;
      this.plan.wait = this.bot.range(...q.react) * 0.5;
      this.plan.err = this.bot.range(-1, 1) * (1.05 - q.aim);
    }
    let turn = k.ax + (k.right ? 1 : 0) - (k.left ? 1 : 0),
      go = -k.ay + (k.up ? 1 : 0) - (k.down ? 1 : 0);
    if (this.isBot(me)) {
      turn = go = 0;
      this.plan.wait -= STEP;
      if (this.plan.wait <= 0) {
        const c = this.plan.call;
        if (c === 0) turn = -1;
        else if (c === 1) turn = 1;
        else if (c === 2) go = 1;
        else if (c === 3) go = -0.7;
        else if (c === 4) {
          // "hit" means near enough to feel for it: shuffle a little, then swing
          const [tx, tz] = this.tip(),
            e = wrapAngle(atan2(s.pot.x - s.x, s.pot.z - s.z) - s.yaw);
          if (hypot(tx - s.pot.x, tz - s.pot.z) < KAOM.hit * (0.75 + Math.abs(this.plan.err) * 1.5)) return this.swing();
          if (Math.abs(e) > 0.14) turn = e > 0 ? -0.6 : 0.6;
          else go = hypot(s.pot.x - s.x, s.pot.z - s.z) > KAOM.stick ? 0.5 : -0.5;
        }
        // stop turning once it feels about right
        if (c < 2 && Math.abs(wrapAngle(atan2(s.pot.x - s.x, s.pot.z - s.z) - s.yaw) + this.plan.err * 0.5) < 0.12) turn = 0;
      }
    }
    turn = clamp(turn, -1, 1);
    go = clamp(go, -1, 1);
    // pressing left turns you to your own left
    // still dizzy from the spinning, less and less
    const dizzy = 0.55 * (s.time / KAOM.time) * sin((KAOM.time - s.time) * 1.3 + s.pot.x);
    s.yaw = wrapAngle(s.yaw - (turn * KAOM.turn + dizzy * (this.cfg.assist ? 0.4 : 1)) * STEP);
    s.moving += (Math.abs(go) - s.moving) * 0.2;
    s.x += sin(s.yaw) * go * KAOM.walk * STEP;
    s.z += cos(s.yaw) * go * KAOM.walk * STEP;
    const r = hypot(s.x, s.z);
    if (r > KAOM.field) {
      // friends turn you back at the edge of the ring
      s.x *= KAOM.field / r;
      s.z *= KAOM.field / r;
    }
  }
  private end() {
    const s = this.s;
    if (!s.pot.broken) this.emit('lose', { p: s.player });
    else this.emit('win', { p: s.player });
    s.phase = 'over';
    s.pt = 0;
    s.moving = 0;
    this.hud.enabled = false;
    this.say(null);
    this.hud.extra = { blind: 0, call: '', left: s.left };
    this.emit('roundEnd');
  }
  private next() {
    const s = this.s,
      to = 1 - s.player,
      round = this.hud.round + (to === 0 ? 1 : 0);
    if (round <= KAOM.pots) {
      if (!this.pass(to, 'handoff.same', false)) this.begin(to, round);
      return;
    }
    const sc = this.hud.scores;
    this.finish({
      scores: sc,
      stats: this.stats,
      statKey: 'kaom.stat',
      unit: 'unit.points',
      record: [...sc],
      tip: 'kaom.tip',
      // equal points: the closer swing
      rank: (a, b) => sc[b] - sc[a] || (Math.abs(this.near[a] - this.near[b]) < 0.02 ? 0 : this.near[a] - this.near[b]),
    });
  }
}
