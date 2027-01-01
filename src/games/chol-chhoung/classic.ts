import { cos, hypot, sin } from '../core/dmath';
import { BaseSim } from '../core/base';
import { approach, clamp, type Rng, rng } from '../core/rng';
import { type Cmd, type Difficulty, type Handoff, type MatchConfig, STEP, type PlayerStats } from '../core/types';
import { planCatch, type CatchPlan } from './bot';
import { type Aim, RULES as R, crossing, launch, stepBall, sweptBody } from './rules';
import type { CholState } from './sim';

/**
 * The form most accounts share: one side throws high, a clean catch earns an aimed throw back,
 * and the thrown-at side tries not to be touched. Numbers marked "ours" are needed by a screen game.
 */
export const CLASSIC = {
  /** ours */ target: 3,
  /** ours */ possessions: 5,
  /** ours: nobody waits forever */ maxTosses: 26,
  aimTime: 7,
  /** read, load, step: the cloth leaves the hand here, the same for both sides */ release: 0.465,
  power: { easy: 0.72, normal: 1.12, hard: 1.42 } as Record<Difficulty, number>,
  /** the player's own throw */ myPower: 0.95,
  /** sidestep speed */ side: 2.45,
  step: 2.6,
} as const;
const SKILL: Record<Difficulty, { lob: number; dodge: number; react: [number, number]; aim: number; lead: number }> = {
  easy: { lob: 0.58, dodge: 0.25, react: [0.34, 0.5], aim: 0.45, lead: 0 },
  normal: { lob: 0.76, dodge: 0.5, react: [0.2, 0.34], aim: 0.2, lead: 0.35 },
  hard: { lob: 0.9, dodge: 0.68, react: [0.14, 0.24], aim: 0.1, lead: 0.6 },
};
/** The high toss that opens every exchange, solved so it drops into the hands at the receiving line. */
export function highToss(side: 1 | -1, z: number, elev = 56): Aim {
  let best: Aim = { z, elev, power: 0.5 },
    d = 9;
  for (let p = 0; p <= 1.001; p += 0.02) {
    const a = { z, elev, power: p },
      c = crossing(launch(side, 0, a), 0, side * (R.court - R.handFront));
    const e = c ? Math.abs(c.b.y - 1.45) : 9;
    if (e < d) {
      d = e;
      best = a;
    }
  }
  return best;
}
/** The low, aimed throw: whatever the speed, it arrives at chest height. */
export function flatElev(power: number) {
  const v = R.vMin + (R.vMax - R.vMin) * power,
    d = R.court * 2 - 0.43;
  let best = 10,
    e = 9;
  for (let k = 0; k < 40; k += 0.5) {
    const a = (k * Math.PI) / 180,
      t = d / (v * cos(a)),
      y = 1.55 + v * sin(a) * t - 0.5 * R.g * t * t;
    if (Math.abs(y - 1.05) < e) {
      e = Math.abs(y - 1.05);
      best = k;
    }
  }
  return Math.max(R.elevMin, best);
}
export class CholClassicSim extends BaseSim<CholState> {
  private s!: CholState;
  private bot!: Rng;
  private plan: CatchPlan | null = null;
  private botZ = 0;
  private held = [
    { l: false, r: false },
    { l: false, r: false },
  ];
  private pressed: number[] = [];
  private stats: PlayerStats[] = [];
  private lob = true;
  private tosses = 0;
  private won = -1;
  private turns = 0;
  /** who each dodging body runs from, and when */
  private dodge: { at: number; to: number }[] = [];
  private nextThrower = 0;
  constructor(c: MatchConfig) {
    super(c);
    this.init();
  }
  snapshot() {
    return this.s;
  }
  protected init() {
    this.bot = rng(this.cfg.seed, 'classic');
    this.stats = [0, 1].map(() => ({ tags: 0, catches: 0, drops: 0, dodges: 0, hit: 0 }));
    this.tosses = this.turns = 0;
    this.s = {
      phase: 'intro',
      pt: 0,
      side: 1,
      thrower: 1,
      catcher: 0,
      aim: { z: 0, elev: 15, power: 0 },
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
      throwNo: 0,
      preview: false,
      landZ: null,
      holder: 1,
      launchIn: 9,
      from: 0,
      danger: false,
      mateZ: [0, 0, 0, 0],
    };
    Object.assign(this.hud, {
      rounds: this.local ? CLASSIC.possessions * 2 : 2,
      round: 1,
      roundUnit: this.local ? 'hud.turn' : 'hud.toThree',
    });
    if (!this.local) this.hud.rounds = CLASSIC.target;
    // player 0 receives the first high toss
    this.open(1);
  }
  private go(p: CholState['phase']) {
    this.s.phase = p;
    this.s.pt = 0;
  }
  private get power() {
    return this.isBot(this.s.thrower) ? CLASSIC.power[this.cfg.difficulty] : CLASSIC.myPower;
  }
  /** the camera stands behind whoever plays, so the second side is mirrored */
  private dirOf(i: number) {
    const h = this.held[i];
    return ((h.r ? 1 : 0) - (h.l ? 1 : 0)) * (i === 1 ? -1 : 1);
  }
  private letGo() {
    this.held = this.held.map(() => ({ l: false, r: false }));
  }
  private control(who: number, scheme: 'catch' | 'throw' | 'dodge' | 'none') {
    if (this.live) this.seat(1 - who, 'none', null);
    const on = scheme !== 'none' && !this.isBot(who);
    this.hud.turn = who;
    this.hud.scheme = on ? scheme : 'none';
    this.hud.enabled = on;
    if (this.live) this.seat(who, this.hud.scheme, null);
  }
  /** A high toss from one side to the other. */
  private open(thrower: number) {
    const s = this.s;
    this.lob = true;
    this.tosses++;
    s.throwNo++;
    s.thrower = s.holder = thrower;
    s.catcher = 1 - thrower;
    s.side = thrower === 0 ? 1 : -1;
    s.result = null;
    s.live = s.charging = s.preview = s.handsUp = s.danger = false;
    s.hitIndex = -1;
    s.landZ = null;
    s.handsAt = -9;
    s.from = 0;
    this.pressed = [];
    this.plan = null;
    this.dodge = [];
    this.letGo();
    const z = this.bot.sign() * this.bot.range(0.35, this.cfg.difficulty === 'easy' ? 1.2 : 1.75);
    s.aim = highToss(s.side, clamp(z * 1.17, -R.maxAimZ, R.maxAimZ), this.bot.range(52, 57));
    this.go('intro');
    this.control(s.catcher, 'catch');
    this.say(this.isBot(s.catcher) ? 'chol.c.botCatch' : 'chol.c.catch');
    if (this.live) {
      this.seat(s.catcher, 'catch', 'chol.c.catch');
      this.seat(thrower, 'none', 'chol.c.botCatch');
    }
  }
  protected onReady(h: Handoff) {
    void h;
    this.open(this.nextThrower);
  }
  protected onInput(p: number, c: Cmd) {
    const s = this.s;
    if (this.isBot(p) || (p !== this.hud.turn && !this.live)) return;
    if (c.t === 'down' || c.t === 'up') {
      const on = c.t === 'down';
      if (c.k === 'left') this.held[p].l = on;
      if (c.k === 'right') this.held[p].r = on;
    }
    if (s.phase === 'aim' && p === s.thrower) {
      if (c.t === 'set' && c.name === 'z') s.aim.z = clamp(c.v, -R.maxAimZ, R.maxAimZ);
      if (c.t === 'drag') {
        if (c.phase === 'cancel') return;
        s.aim.z = clamp(-c.y * 1.15, -R.maxAimZ, R.maxAimZ);
        if (c.phase === 'end' && hypot(c.x, c.y) > 0.35) this.release();
      }
      if (((c.t === 'down' && c.k === 'act') || (c.t === 'set' && c.name === 'throw')) && s.pt > 0.2) this.release();
    } else if (this.lob && p === s.catcher && c.t === 'down' && c.k === 'act') this.hands(c.ago ?? 0);
  }
  private hands(ago: number) {
    const s = this.s;
    if (s.phase !== 'flight' || this.t - s.handsAt < R.cooldown) return;
    s.handsAt = this.t - clamp(ago, 0, 0.1);
    this.pressed.push(s.handsAt);
    this.emit('hands', { p: s.catcher });
  }
  /** The side that caught it aims back. */
  private startAim() {
    const s = this.s,
      who = s.catcher;
    this.lob = false;
    s.thrower = s.holder = who;
    s.catcher = 1 - who;
    s.side = who === 0 ? 1 : -1;
    s.result = null;
    s.landZ = null;
    s.handsUp = false;
    s.from = s.catchZ[who];
    s.aim = { z: 0, elev: flatElev(this.power), power: 0.02 };
    s.charging = true;
    s.preview = !this.isBot(who);
    s.danger = true;
    this.letGo();
    this.dodge = [];
    this.go('aim');
    this.emit('settle');
    if (this.isBot(who)) {
      this.control(s.catcher, 'dodge');
      this.say('chol.c.botAims');
    } else {
      this.control(who, 'throw');
      this.say('chol.c.aim');
      if (this.live) {
        this.seat(who, 'throw', 'chol.c.aim');
        this.seat(s.catcher, 'dodge', 'chol.c.botAims');
      }
    }
  }
  private release() {
    const s = this.s;
    s.charging = s.preview = false;
    this.go('windup');
    this.emit('windup', { p: s.thrower });
    // one device, one pair of hands: friends opposite dodge on their own until the device is passed
    if (this.local) {
      this.control(s.thrower, 'none');
      this.say(null);
      return;
    }
    this.control(s.catcher, 'dodge');
    this.say(this.isBot(s.catcher) ? null : 'chol.c.dodge');
    if (this.live) this.seat(s.catcher, 'dodge', 'chol.c.dodge');
  }
  private launchNow() {
    const s = this.s,
      bot = this.isBot(s.thrower),
      k = SKILL[this.cfg.difficulty];
    if (!this.lob && bot) {
      const at = s.catchZ[s.catcher] + this.dirOf(s.catcher) * k.lead + this.bot.range(-k.aim, k.aim);
      s.aim.z = clamp(s.from! + (at - s.from!) * 1.12, -R.maxAimZ, R.maxAimZ);
    }
    s.ball = launch(s.side, this.lob ? 0 : s.from!, s.aim);
    s.prev = { x: s.ball.x, y: s.ball.y, z: s.ball.z };
    s.live = true;
    this.go('flight');
    const c = crossing(s.ball, 0, s.side * (R.court - (this.lob ? R.handFront : 0)));
    s.landZ = c ? c.b.z : null;
    if (this.lob && this.isBot(s.catcher)) {
      this.plan = planCatch(this.bot, this.cfg.difficulty, s.ball, 0, s.side * (R.court - R.handFront));
      if (this.bot() > k.lob) this.plan.press = 99;
    }
    if (!this.lob) this.planDodge(c?.b.z ?? 0);
    this.emit('launch', { p: s.thrower, x: s.ball.x, y: s.ball.y, z: s.ball.z, v: hypot(s.ball.vx, s.ball.vy) });
  }
  /** Friends near the line of flight step aside, if they read it in time. */
  private planDodge(z: number) {
    const s = this.s,
      k = SKILL[this.cfg.difficulty],
      guard = !this.local && !this.isBot(s.catcher);
    const at = [s.catchZ[s.catcher], R.lanes[0] + s.mateZ![s.catcher * 2], R.lanes[2] + s.mateZ![s.catcher * 2 + 1]];
    this.dodge = at.map((x, i) => {
      const near = Math.abs(x - z) < 0.6,
        quick = this.bot() < (guard ? 0.9 : k.dodge);
      if (!near || !quick || (i === 0 && guard)) return { at: 99, to: x };
      const way = x === z ? this.bot.sign() : Math.sign(x - z);
      return { at: this.bot.range(...k.react), to: clamp(x + way * 0.85, -R.halfWidth, R.halfWidth) };
    });
  }
  private move() {
    const s = this.s,
      me = this.live ? s.catcher : this.hud.enabled ? this.hud.turn : -1,
      dir = me < 0 ? 0 : this.dirOf(me);
    for (const i of [0, 1]) {
      const catching = this.lob && i === s.catcher,
        dodging = !this.lob && i === s.catcher;
      if (i === me && s.phase !== 'resolve' && (catching || dodging)) {
        s.catchZ[i] = clamp(
          s.catchZ[i] + dir * (catching ? R.move : CLASSIC.side) * (this.cfg.assist ? 1.2 : 1) * STEP,
          -R.halfWidth,
          R.halfWidth,
        );
        continue;
      }
      if (s.phase === 'resolve') continue;
      if (this.isBot(i) || (this.local && dodging)) {
        if (catching && s.phase === 'flight' && this.plan && s.pt > this.plan.at) {
          s.catchZ[i] = approach(s.catchZ[i], this.plan.z, R.move * this.plan.speed * STEP);
          if (s.pt >= this.plan.press && !this.pressed.length) this.hands(0);
        } else if (dodging && s.phase === 'aim')
          s.catchZ[i] = approach(s.catchZ[i], sin(this.t * 1.7 + this.cfg.seed) * 1.1, 1.5 * STEP);
        else if (dodging && s.phase === 'flight' && s.pt > (this.dodge[0]?.at ?? 99))
          s.catchZ[i] = approach(s.catchZ[i], this.dodge[0].to, CLASSIC.step * STEP);
        else if (!catching && !dodging) s.catchZ[i] = approach(s.catchZ[i], this.lob ? 0 : s.catchZ[i], 1.4 * STEP);
      } else if (!catching && !dodging && this.lob) s.catchZ[i] = approach(s.catchZ[i], 0, 1.4 * STEP);
    }
    for (let j = 0; j < 4; j++) {
      const side = j >> 1,
        k = (j & 1) + 1,
        base = R.lanes[j & 1 ? 2 : 0],
        run = !this.lob && side === s.catcher && s.phase === 'flight' && s.pt > (this.dodge[k]?.at ?? 99);
      if (run) s.mateZ![j] = approach(s.mateZ![j], this.dodge[k].to - base, CLASSIC.step * STEP);
      else if (s.phase === 'intro') s.mateZ![j] = approach(s.mateZ![j], 0, 1.2 * STEP);
    }
  }
  protected step() {
    const s = this.s;
    s.pt += STEP;
    const since = this.t - s.handsAt,
      close = R.windowClose + (this.cfg.assist && !this.isBot(s.catcher) ? R.windowAssist : 0);
    s.handsUp = this.lob && since >= R.windowOpen && since <= close;
    this.hud.time = null;
    if (s.phase === 'aim') {
      if (this.isBot(s.thrower)) {
        const k = clamp((s.pt - 0.3) / 0.7, 0, 1),
          track = clamp(s.catchZ[s.catcher] * 1.12, -R.maxAimZ, R.maxAimZ);
        s.aim.power = this.power * k;
        this.botZ = approach(this.botZ, track, 2.2 * STEP);
        s.aim.z = this.botZ;
        if (s.pt > 1.15 + (this.cfg.seed % 7) * 0.05) this.release();
      } else {
        s.aim.power = this.power * clamp(s.pt / 0.35, 0, 1);
        const dir = this.dirOf(s.thrower);
        s.aim.z = clamp(s.aim.z + dir * 3.1 * STEP, -R.maxAimZ, R.maxAimZ);
        this.hud.time = Math.max(0, CLASSIC.aimTime - s.pt);
        if (s.pt > CLASSIC.aimTime) this.release();
      }
    }
    this.move();
    s.launchIn = s.phase === 'lob' ? 0.55 - s.pt : s.phase === 'windup' ? CLASSIC.release - s.pt : 9;
    if (s.phase === 'intro') {
      if (s.pt > (this.tosses === 1 ? 1.1 : 0.8)) {
        this.go('lob');
        this.emit('windup', { p: s.thrower });
      }
    } else if (s.phase === 'lob') {
      if (s.pt > 0.55) this.launchNow();
    } else if (s.phase === 'windup') {
      if (s.pt > CLASSIC.release) {
        s.aim.power = this.power;
        this.launchNow();
      }
    } else if (s.phase === 'flight') this.fly();
    else if (s.phase === 'resolve') this.rest();
  }
  private rest() {
    const s = this.s;
    if (s.live) {
      stepBall(s.ball, 0);
      if (s.ball.y < R.ballR) {
        s.ball.y = R.ballR;
        if (s.ball.vy < -1) this.emit('bounce', { x: s.ball.x, z: s.ball.z, v: -s.ball.vy });
        s.ball.vy = Math.abs(s.ball.vy) * 0.28;
        s.ball.vx *= 0.55;
        s.ball.vz *= 0.5;
      }
    }
    if (s.pt < (s.result === 'catch' ? 0.95 : 1.9)) return;
    if (s.result === 'catch') return this.startAim();
    this.next();
  }
  private fly() {
    const s = this.s,
      b = s.ball,
      a = { x: b.x, y: b.y, z: b.z },
      cx = s.side * R.court;
    s.prev = a;
    stepBall(b, 0);
    const cz = s.catchZ[s.catcher];
    if (this.lob) {
      const hx = cx - s.side * R.handFront,
        assist = this.cfg.assist && !this.isBot(s.catcher) ? 0.16 : 0,
        near = (b.x - hx) * s.side > -0.05 && (b.x - cx) * s.side < 0.15;
      if (s.handsUp && near && Math.abs(b.z - cz) <= R.reach + assist && b.y >= R.handLow && b.y <= R.handHigh)
        return this.settle('catch', -1);
      if (b.y <= R.ballR || (b.x - cx) * s.side > 0.9) this.settle('miss', -1);
      return;
    }
    const bodies: [number, number][] = [
      [cx, cz],
      [s.side * R.lineX, R.lanes[0] + s.mateZ![s.catcher * 2]],
      [s.side * R.lineX, R.lanes[2] + s.mateZ![s.catcher * 2 + 1]],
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
  private settle(r: 'catch' | 'tag' | 'miss', hit: number) {
    const s = this.s,
      c = s.catcher,
      t = s.thrower;
    s.result = r;
    s.hitIndex = hit;
    this.go('resolve');
    this.hud.enabled = false;
    if (this.live) [0, 1].forEach((i) => this.seat(i, 'none', null));
    this.won = -1;
    if (r === 'catch') {
      s.live = false;
      s.holder = c;
      this.stats[c].catches++;
      this.toast('chol.c.caught', 'great');
      this.say(null);
    } else if (r === 'tag') {
      s.ball.vx *= -0.16;
      s.ball.vz = Math.sign(s.ball.z - s.catchZ[c] || 1) * 0.5;
      s.ball.vy = 1.5;
      this.stats[t].tags++;
      this.stats[c].hit++;
      this.won = t;
      this.award(`toss${s.throwNo}`, t, 1);
      this.toast('chol.c.tagged', this.isBot(t) ? 'bad' : 'great', { p: t });
      this.say('chol.songTag');
      this.emit('roundEnd', { i: s.throwNo });
    } else if (this.lob) {
      this.stats[c].drops++;
      this.toast('chol.c.dropped', 'info', { p: c });
      this.say('chol.songMiss');
    } else {
      this.stats[c].dodges++;
      this.toast('chol.c.escaped', this.isBot(t) ? 'good' : 'info');
      this.say('chol.songMiss');
    }
    this.emit(r, { p: r === 'catch' ? c : t, x: s.ball.x, y: s.ball.y, z: s.ball.z, i: hit, flag: r !== 'miss' });
  }
  private next() {
    const s = this.s,
      sc = this.hud.scores;
    if (this.local) {
      // one person at a time holds the device, so possessions simply alternate
      this.turns++;
      if (this.turns >= CLASSIC.possessions * 2) return this.end();
      const up = this.turns % 2;
      this.hud.round = this.turns + 1;
      this.nextThrower = 1 - up;
      if (!this.pass(up, 'handoff.same', false)) this.open(this.nextThrower);
      return;
    }
    if (Math.max(...sc) >= CLASSIC.target || this.tosses >= CLASSIC.maxTosses) return this.end();
    // dropped: that side picks it up and throws high. Touched: the touched side opens again.
    // Dodged: ours, so that both sides get to catch: the next high toss goes to the people who dodged
    this.open(!this.lob && s.result === 'miss' ? s.thrower : s.catcher);
  }
  private end() {
    const a = this.stats[this.viewer],
      sc = this.hud.scores;
    this.finish({
      scores: sc,
      stats: this.stats,
      statKey: 'chol.stat',
      unit: 'unit.points',
      record: [...sc],
      tip: a.drops > a.catches ? 'chol.c.tipCatch' : a.hit > 1 ? 'chol.c.tipDodge' : 'chol.c.tipAim',
    });
  }
}
