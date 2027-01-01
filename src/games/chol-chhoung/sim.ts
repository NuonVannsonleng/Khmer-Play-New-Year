import { hypot, sin } from '../core/dmath';
import { BaseSim } from '../core/base';
import { approach, clamp, type Rng, rng } from '../core/rng';
import { type Cmd, type Handoff, STEP, type PlayerStats } from '../core/types';
import { type Aim, type Ball, RULES as R, crossing, launch, stepBall, sweptBody } from './rules';
import { type CatchPlan, planCatch, planThrow } from './bot';

type Phase = 'intro' | 'lob' | 'aim' | 'windup' | 'flight' | 'resolve';
export type Result = 'catch' | 'tag' | 'miss';
export interface CholState {
  phase: Phase;
  pt: number;
  side: 1 | -1;
  thrower: number;
  catcher: number;
  aim: Aim;
  charging: boolean;
  ball: Ball;
  live: boolean;
  prev: { x: number; y: number; z: number };
  catchZ: [number, number];
  handsAt: number;
  handsUp: boolean;
  wind: number;
  result: Result | null;
  hitIndex: number;
  throwNo: number;
  preview: boolean;
  landZ: number | null;
  holder: number;
  /** seconds until the cloth leaves the hand */ launchIn: number;
  /** classic only: where the aimed throw starts */ from?: number;
  /** classic only: this throw is meant to touch, so the mark is a warning */ danger?: boolean;
  /** classic only: how far each teammate has stepped from their place */ mateZ?: [number, number, number, number];
}

/** Three pairs of throws. Every throw resolves through a single `settle`, so one cloth can never pay twice. */
export class CholSim extends BaseSim<CholState> {
  private s!: CholState;
  private bot!: Rng;
  private env!: Rng;
  private plan: CatchPlan | null = null;
  private botAim: Aim | null = null;
  private held = { l: false, r: false, u: false, d: false, act: false };
  private pressed: number[] = [];
  private stats: PlayerStats[] = [];
  private winds: number[] = [];
  private chargeDir = 1;
  constructor(c: ConstructorParameters<typeof BaseSim>[0]) {
    super(c);
    this.init();
  }
  snapshot() {
    return this.s;
  }
  protected init() {
    this.bot = rng(this.cfg.seed, 'bot');
    this.env = rng(this.cfg.seed, 'wind');
    const w1 = this.env.sign() * this.env.range(0.7, 1.1),
      w2 = -Math.sign(w1) * this.env.range(1.4, 2.1);
    this.winds = [0, w1, w2];
    this.stats = [0, 1].map(() => ({ tags: 0, catches: 0, throws: 0, early: 0, late: 0, reach: 0, wide: 0 }));
    this.s = {
      phase: 'intro',
      pt: 0,
      side: 1,
      thrower: 0,
      catcher: 1,
      aim: { z: 0, elev: 16, power: 0.55 },
      charging: false,
      ball: launch(1, 0, { z: 0, elev: 20, power: 0.5 }),
      live: false,
      prev: { x: 0, y: 0, z: 0 },
      catchZ: [0, 0],
      handsAt: -9,
      handsUp: false,
      wind: 0,
      result: null,
      hitIndex: -1,
      throwNo: this.cfg.practice ? -2 : 0,
      preview: true,
      landZ: null,
      holder: 0,
      launchIn: 9,
    };
    Object.assign(this.hud, { rounds: R.pairs, roundUnit: 'hud.pair' });
    this.startThrow();
  }
  /** -2: a friend lobs one to you. -1: you aim a free return. 0–5: the scored exchange. */
  private startThrow() {
    const s = this.s,
      n = s.throwNo;
    s.thrower = n === -2 ? 1 : n === -1 ? 0 : n % 2;
    s.catcher = 1 - s.thrower;
    s.side = s.thrower === 0 ? 1 : -1;
    s.holder = s.thrower;
    s.wind = n < 0 ? 0 : this.winds[Math.floor(n / 2)];
    s.result = null;
    s.live = false;
    s.hitIndex = -1;
    s.landZ = null;
    s.handsUp = false;
    s.handsAt = -9;
    s.aim = { z: 0, elev: 16, power: 0 };
    s.charging = false;
    this.held = { l: false, r: false, u: false, d: false, act: false };
    this.pressed = [];
    this.plan = null;
    this.botAim = null;
    this.hud.practice = n < 0;
    this.hud.round = Math.max(1, Math.floor(n / 2) + 1);
    this.hud.wind = n < 0 ? null : s.wind;
    this.hud.time = null;
    this.go(n === -2 ? 'lob' : 'intro');
  }
  private go(p: Phase) {
    const s = this.s;
    s.phase = p;
    s.pt = 0;
    this.hud.enabled = false;
    if (p === 'aim') {
      this.hud.turn = s.thrower;
      s.preview = !this.isBot(s.thrower);
      this.hud.scheme = 'aim';
      this.hud.enabled = !this.isBot(s.thrower);
      if (this.isBot(s.thrower)) this.botAim = planThrow(this.bot, this.cfg.difficulty, s.side, 0, s.catchZ[s.catcher], s.wind);
      this.say(this.isBot(s.thrower) ? 'chol.botAims' : s.throwNo < 0 ? 'chol.practiceAim' : 'chol.aim');
    }
    if (p === 'windup' || p === 'lob') {
      this.hud.turn = s.catcher;
      this.hud.scheme = this.isBot(s.catcher) ? 'none' : 'catch';
      this.hud.enabled = !this.isBot(s.catcher);
      this.emit('windup', { p: s.thrower });
    }
  }
  protected onReady(h: Handoff) {
    void h;
    this.go('windup');
    this.say('chol.defend');
  }
  protected onInput(p: number, c: Cmd) {
    const s = this.s,
      H = this.held;
    if (c.t === 'down' || c.t === 'up') {
      const on = c.t === 'down';
      if (c.k === 'left') H.l = on;
      if (c.k === 'right') H.r = on;
      if (c.k === 'up') H.u = on;
      if (c.k === 'down') H.d = on;
      if (c.k === 'act') H.act = on;
    }
    if (s.phase === 'aim' && p === s.thrower && !this.isBot(p)) this.aimInput(c);
    else if (p === s.catcher && c.t === 'down' && c.k === 'act' && !this.isBot(p)) this.hands(c.ago ?? 0);
  }
  private aimInput(c: Cmd) {
    const s = this.s;
    if (c.t === 'down') {
      if (c.k === 'left' || c.k === 'right') s.aim.z = this.nudgeLane(c.k === 'right' ? 1 : -1);
      if (c.k === 'act' && s.pt > 0.15) {
        s.charging = true;
        s.aim.power = 0;
        this.chargeDir = 1;
        this.emit('grip', { p: s.thrower });
      }
      if (c.k === 'alt') {
        s.charging = false;
        s.aim.power = 0;
      }
    } else if (c.t === 'up' && c.k === 'act' && s.charging) {
      if (s.aim.power > 0.03) this.lock();
      else s.charging = false;
    } else if (c.t === 'set') {
      if (c.name === 'elev') s.aim.elev = clamp(c.v, R.elevMin, R.elevMax);
      if (c.name === 'z') s.aim.z = clamp(c.v, -R.maxAimZ, R.maxAimZ);
      if (c.name === 'power') s.aim.power = clamp(c.v, 0, 1);
      if (c.name === 'throw' && s.pt > 0.15) {
        if (s.aim.power < 0.05) s.aim.power = 0.5;
        this.lock();
      }
    } else if (c.t === 'drag') {
      const d = hypot(c.x, c.y);
      if (c.phase === 'cancel' || (c.phase === 'end' && d < 0.28)) {
        s.charging = false;
        s.aim.power = 0;
        return;
      }
      s.charging = d > 0.1;
      s.aim.power = clamp((c.x - 0.15) / 2.1, 0, 1);
      s.aim.z = clamp(-c.y * 1.15, -R.maxAimZ, R.maxAimZ);
      if (c.phase === 'end' && s.pt > 0.15) {
        if (s.aim.power > 0.04) this.lock();
        else s.charging = false;
      }
    }
  }
  /** left/right are as seen by the camera on the sideline: +z is nearer the viewer. */
  private nudgeLane(d: 1 | -1) {
    const i = R.lanes.reduce<number>((b, z, k) => (Math.abs(z - this.s.aim.z) < Math.abs(R.lanes[b] - this.s.aim.z) ? k : b), 0);
    return R.lanes[clamp(i + d, 0, 2)];
  }
  private lock() {
    const s = this.s;
    s.charging = false;
    s.preview = false;
    this.stats[s.thrower].throws++;
    if (s.throwNo >= 0 && this.pass(s.catcher, 'handoff.chol', true)) return;
    this.go('windup');
    if (!this.isBot(s.catcher)) this.say('chol.defend');
    else this.say(null);
  }
  private hands(ago: number) {
    const s = this.s;
    if ((s.phase !== 'flight' && s.phase !== 'windup' && s.phase !== 'lob') || this.t - s.handsAt < R.cooldown) return;
    s.handsAt = this.t - clamp(ago, 0, 0.1);
    this.pressed.push(s.handsAt);
    this.emit('hands', { p: s.catcher });
  }
  private launchNow() {
    const s = this.s;
    s.ball = launch(s.side, 0, s.throwNo === -2 ? { z: 0, elev: 55, power: 0.6 } : s.aim);
    s.prev = { x: s.ball.x, y: s.ball.y, z: s.ball.z };
    s.live = true;
    s.phase = 'flight';
    s.pt = 0;
    const c = crossing(s.ball, s.wind, s.side * (R.court - R.handFront));
    s.landZ = c ? c.b.z : null;
    if (this.isBot(s.catcher))
      this.plan = planCatch(this.bot, this.cfg.difficulty, s.ball, s.wind, s.side * (R.court - R.handFront));
    this.emit('launch', { p: s.thrower, x: s.ball.x, y: s.ball.y, z: s.ball.z, v: hypot(s.ball.vx, s.ball.vy) });
  }
  protected step() {
    const s = this.s,
      H = this.held;
    s.pt += STEP;
    const since = this.t - s.handsAt,
      close = R.windowClose + (this.cfg.assist && !this.isBot(s.catcher) ? R.windowAssist : 0);
    s.handsUp = since >= R.windowOpen && since <= close;
    if (s.phase === 'aim') {
      if (this.isBot(s.thrower)) {
        const a = this.botAim!,
          k = clamp((s.pt - 0.35) / 0.75, 0, 1);
        s.charging = k > 0;
        s.aim = { z: a.z * k, elev: a.elev, power: a.power * k };
        if (s.pt > 1.25) this.lock();
      } else {
        this.hud.time = s.throwNo < 0 ? null : Math.max(0, R.aimTime - s.pt);
        const e = (H.u ? 1 : 0) - (H.d ? 1 : 0);
        if (e) s.aim.elev = clamp(s.aim.elev + e * 38 * STEP, R.elevMin, R.elevMax);
        if (s.charging && H.act) {
          s.aim.power += this.chargeDir * 0.78 * STEP;
          if (s.aim.power >= 1) {
            s.aim.power = 1;
            this.chargeDir = -1;
          }
          if (s.aim.power <= 0.05) this.chargeDir = 1;
        }
        if (s.throwNo >= 0 && s.pt > R.aimTime) {
          if (s.aim.power < 0.2) s.aim.power = 0.5;
          this.lock();
        }
      }
    }
    this.moveCatchers();
    const wait = (this.isBot(s.thrower) || !this.local ? 0 : R.windup) + R.launchDelay;
    s.launchIn = s.phase === 'lob' ? 1.5 - s.pt : s.phase === 'windup' ? wait - s.pt : 9;
    if (s.phase === 'intro' && s.pt > 0.7) this.go('aim');
    else if (s.phase === 'lob') {
      if (s.pt === STEP) this.say('chol.practiceCatch');
      if (s.pt > 1.5) this.launchNow();
    } else if (s.phase === 'windup' && s.pt > wait) this.launchNow();
    else if (s.phase === 'flight') this.fly();
    else if (s.phase === 'resolve') {
      if (s.live) {
        stepBall(s.ball, s.wind);
        if (s.ball.y < R.ballR) {
          s.ball.y = R.ballR;
          if (s.ball.vy < -1) this.emit('bounce', { x: s.ball.x, z: s.ball.z, v: -s.ball.vy });
          s.ball.vy = Math.abs(s.ball.vy) * 0.28;
          s.ball.vx *= 0.55;
          s.ball.vz *= 0.5;
        }
      }
      if (s.pt > (s.throwNo < 0 ? 1.9 : 2.1)) this.next();
    }
  }
  private moveCatchers() {
    const s = this.s,
      c = s.catcher,
      H = this.held,
      lim = R.halfWidth;
    const act = s.phase === 'flight' || s.phase === 'windup' || s.phase === 'lob';
    for (const i of [0, 1]) {
      if (i !== c || s.phase === 'resolve' || s.phase === 'intro') {
        s.catchZ[i] = approach(s.catchZ[i], 0, 1.4 * STEP);
        continue;
      }
      if (this.isBot(c)) {
        if (s.phase === 'aim') s.catchZ[i] = approach(s.catchZ[i], sin(this.t * 1.25 + this.cfg.seed) * 0.75, 1.1 * STEP);
        else if (s.phase === 'flight' && this.plan && s.pt > this.plan.at) {
          s.catchZ[i] = approach(s.catchZ[i], this.plan.z, R.move * this.plan.speed * STEP);
          if (s.pt >= this.plan.press && !this.pressed.length) this.hands(0);
        }
      } else if (act) {
        s.catchZ[i] = clamp(s.catchZ[i] + ((H.r ? 1 : 0) - (H.l ? 1 : 0)) * R.move * STEP, -lim, lim);
      }
    }
  }
  private fly() {
    const s = this.s,
      b = s.ball,
      a = { x: b.x, y: b.y, z: b.z };
    s.prev = a;
    stepBall(b, s.wind);
    const cx = s.side * R.court,
      hx = cx - s.side * R.handFront,
      cz = s.catchZ[s.catcher];
    const crossed = (a.x - hx) * s.side < 0 && (b.x - hx) * s.side >= 0; // hands first
    if (crossed && s.handsUp) {
      const k = (hx - a.x) / (b.x - a.x || 1),
        y = a.y + (b.y - a.y) * k,
        z = a.z + (b.z - a.z) * k,
        reach = R.reach + (this.cfg.assist && !this.isBot(s.catcher) ? 0.14 : 0);
      if (Math.abs(z - cz) <= reach && y >= R.handLow && y <= R.handHigh) return this.settle('catch', -1);
    }
    // the open hands stay a target until the cloth reaches the torso
    if (
      s.handsUp &&
      (b.x - hx) * s.side > 0 &&
      (b.x - cx) * s.side < 0.1 &&
      Math.abs(b.z - cz) < R.reach * 0.75 &&
      b.y >= R.handLow &&
      b.y <= R.handHigh
    )
      return this.settle('catch', -1);
    const bodies: [number, number][] = [
      [cx, cz],
      [s.side * R.lineX, R.lanes[0]],
      [s.side * R.lineX, R.lanes[2]],
    ];
    let hit = -1,
      ht = 2;
    bodies.forEach(([x, z], i) => {
      const t = sweptBody(a.x, a.y, a.z, b.x, b.y, b.z, x, z, R.bodyR + R.ballR);
      if (t !== null && t < ht) {
        ht = t;
        hit = i;
      }
    });
    if (hit >= 0) return this.settle('tag', hit);
    if (b.y <= R.ballR || Math.abs(b.x) > R.lineX + 1.2) this.settle('miss', -1);
  }
  private settle(r: Result, hit: number) {
    const s = this.s,
      n = s.throwNo,
      real = n >= 0,
      T = this.stats[s.thrower],
      C = this.stats[s.catcher],
      arrive = this.t,
      near = this.pressed.filter((p) => arrive - p < 1.0),
      dz = s.ball.z - s.catchZ[s.catcher];
    s.result = r;
    s.hitIndex = hit;
    s.phase = 'resolve';
    s.pt = 0;
    this.hud.enabled = false;
    this.hud.time = null;
    const human = !this.isBot(s.catcher);
    if (r === 'catch') {
      s.live = false;
      s.holder = s.catcher;
      C.catches++;
      if (real) this.award(`throw${n}`, s.catcher, R.catch);
      this.toast(real ? 'chol.caught' : 'chol.caughtPractice', 'great', { p: s.catcher });
    } else {
      const why =
        hit === 0 || (hit < 0 && Math.abs(dz) < R.reach)
          ? near.length
            ? arrive - near[near.length - 1] < 0.06
              ? 'late'
              : 'early'
            : 'late'
          : 'reach';
      if (why === 'early') C.early++;
      else if (why === 'late') C.late++;
      else C.reach++;
      if (r === 'tag') {
        T.tags++;
        s.ball.vx *= -0.16;
        s.ball.vz = Math.sign(dz || 1) * 0.5;
        s.ball.vy = 1.5;
        if (real) this.award(`throw${n}`, s.thrower, R.tag);
        this.toast(
          human ? (why === 'early' ? 'chol.tagEarly' : why === 'late' ? 'chol.tagLate' : 'chol.tagReach') : 'chol.tagged',
          human ? 'bad' : 'great',
          { p: s.thrower },
        );
      } else {
        T.wide++;
        const short = (s.ball.x - s.side * R.court) * s.side < 0,
          high = !short && s.ball.y > 1.2;
        this.toast(
          human
            ? real
              ? 'chol.missSafe'
              : 'chol.practiceMissed'
            : short
              ? 'chol.short'
              : high || (s.ball.x * s.side > R.lineX && Math.abs(s.ball.z - R.lanes[0]) < 0.5)
                ? 'chol.high'
                : 'chol.wide',
          'info',
        );
      }
    }
    this.say(r === 'catch' ? 'chol.songReturn' : r === 'tag' ? 'chol.songTag' : 'chol.songMiss');
    this.emit(r, { p: r === 'catch' ? s.catcher : s.thrower, x: s.ball.x, y: s.ball.y, z: s.ball.z, i: hit, flag: real });
    if (real && n % 2 === 1) this.emit('roundEnd', { i: Math.floor(n / 2) });
  }
  private next() {
    const s = this.s;
    s.throwNo++;
    if (s.throwNo >= R.pairs * 2) {
      const st = this.stats,
        me = this.hud.scores;
      const a = st[0],
        tip =
          me[0] >= me[1] && a.wide === 0
            ? 'chol.tipGood'
            : a.wide > 1
              ? 'chol.tipAim'
              : a.early > a.late
                ? 'chol.tipEarly'
                : a.reach
                  ? 'chol.tipReach'
                  : 'chol.tipLate';
      this.finish({ scores: me, stats: st, statKey: 'chol.stat', tip, unit: 'unit.points', record: [...me] });
      return;
    }
    this.startThrow();
  }
}
