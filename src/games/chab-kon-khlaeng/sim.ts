import { atan2, cos, exp, hypot, sin } from '../core/dmath';
import { BaseSim } from '../core/base';
import { clamp, type Rng, rng, wrapAngle } from '../core/rng';
import { type Cmd, type Handoff, type MatchConfig, STEP, type PlayerStats } from '../core/types';
import { type Attack, RULES as R, attackPlan } from './rules';

export interface Body {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
}
type HawkPhase = 'circle' | 'telegraph' | 'dash' | 'recover';
export interface ChabState {
  phase: 'intro' | 'play' | 'over';
  pt: number;
  time: number;
  player: number;
  hen: Body;
  chain: Body[];
  hawk: Body;
  hawkPhase: HawkPhase;
  hp: number;
  dir: 1 | -1;
  feint: boolean;
  blockT: number;
  cool: number;
  blocks: number;
  danger: number;
  caught: boolean;
  gapLine: boolean;
  /** the player whose avatar leads the line */ henOf: number;
}
/** what one person is pressing */
const still = () => ({ x: 0, y: 0, l: false, r: false, u: false, d: false });
const body = (x: number, z: number, yaw: number): Body => ({ x, z, yaw, vx: 0, vz: 0 });

export class ChabSim extends BaseSim<ChabState> {
  private s!: ChabState;
  private plan: Attack[] = [];
  private ai = 0;
  private hands = [0, 1].map(still);
  private bot!: Rng;
  private runs: { time: number; blocks: number }[] = [];
  private stats: PlayerStats[] = [];
  private aim = { x: 0, z: 0 };
  private blocked = false;
  private botDelay = 0;
  private seen: { x: number; z: number }[] = [];
  private willBlock = true;
  private hunt = false;
  constructor(
    c: MatchConfig,
    private headless = false,
  ) {
    super(c);
    this.init();
  }
  snapshot() {
    return this.s;
  }
  protected init() {
    this.plan = attackPlan(this.cfg.seed, this.cfg.difficulty);
    this.stats = this.cfg.players.map(() => ({ blocks: 0, tenths: 0, pressed: 0 }));
    this.runs = [];
    this.hud.rounds = this.local || this.both ? 2 : 1;
    this.hud.roundUnit = 'hud.turn';
    if (!this.local && !this.headless && !this.both && this.isBot(1)) {
      const g = new ChabSim({ ...this.cfg, players: [{ ...this.cfg.players[1] }], botSeed: this.cfg.seed + 911 }, true);
      for (let i = 0; i < 60 * 50 && !g.done; i++) g.fixedStep();
      this.runs[1] = g.runs[0];
      this.hud.target = { who: 1, score: Math.round(g.runs[0].time * 10) / 10, live: false };
    }
    this.begin(0);
  }
  /** classic, alone: guard the line first, then chase it */
  private get both() {
    return this.cfg.variant === 'classic' && !this.local && !this.headless && this.cfg.players.length > 1;
  }
  private get henBot() {
    return !this.live && (this.hunt || this.isBot(this.s.player));
  }
  private begin(player: number, hunt = false) {
    this.hunt = hunt;
    this.tired = 0;
    this.bot = rng((this.cfg.botSeed ?? this.cfg.seed) + player, 'bot');
    this.ai = 0;
    this.hands = [0, 1].map(still);
    this.botDelay = 0;
    this.seen = [];
    this.s = {
      phase: 'intro',
      pt: 0,
      time: 0,
      player,
      hen: body(0, 0.9, 0),
      chain: Array.from({ length: R.chicks }, (_, i) => body(0, 0.9 - R.space * (i + 1), 0)),
      hawk: body(0, 3.5, Math.PI),
      hawkPhase: 'circle',
      hp: 0,
      dir: 1,
      feint: false,
      blockT: -1,
      cool: 0,
      blocks: 0,
      danger: 0,
      caught: false,
      gapLine: false,
      henOf: hunt ? 1 : player,
    };
    Object.assign(this.hud, {
      turn: player,
      round: hunt ? 2 : player + 1,
      scheme: hunt ? 'hunt' : 'stick',
      enabled: !this.isBot(player),
      time: R.time,
    });
    if (this.live) {
      this.seat(this.s.henOf, 'stick', 'chab.c.hen');
      this.seat(1 - this.s.henOf, 'hunt', 'chab.c.hawk');
    }
    this.say(hunt ? 'chab.c.hawk' : this.cfg.variant === 'classic' ? 'chab.c.hen' : 'chab.cue');
  }
  protected onReady(h: Handoff) {
    this.begin(h.to);
  }
  protected onInput(p: number, c: Cmd) {
    const s = this.s,
      H = this.hands[p];
    if ((p !== s.player && !this.live) || this.isBot(p)) return;
    if (c.t === 'axis') {
      H.x = clamp(c.x, -1, 1);
      H.y = clamp(c.y, -1, 1);
    }
    if (c.t === 'down' || c.t === 'up') {
      const on = c.t === 'down';
      if (c.k === 'left') H.l = on;
      if (c.k === 'right') H.r = on;
      if (c.k === 'up') H.u = on;
      if (c.k === 'down') H.d = on;
      if (c.k === 'act' && on) {
        if (this.live ? p !== s.henOf : this.hunt) this.lunge();
        else this.block();
      }
    }
  }
  /** One burst of speed, then a breath. */
  private lunge() {
    const s = this.s;
    if (s.phase !== 'play' || this.tired > 0) return;
    this.tired = 1.25;
    this.blocked = false;
    this.phase('dash');
    this.emit('dash', { p: this.live ? 1 - s.henOf : s.player });
  }
  private tired = 0;
  private block() {
    const s = this.s;
    if (s.phase !== 'play' || s.cool > 0) return;
    s.blockT = 0;
    s.cool = R.cooldown;
    if (this.live) this.stats[s.henOf].pressed++;
    else if (!this.hunt) this.stats[s.player].pressed++;
    this.emit('block', { p: s.henOf });
  }
  private wish() {
    return this.henBot ? this.botWish() : this.handWish(this.live ? this.s.henOf : this.s.player);
  }
  private handWish(p: number) {
    const H = this.hands[p];
    let x = H.x + (H.r ? 1 : 0) - (H.l ? 1 : 0),
      z = H.y + (H.d ? 1 : 0) - (H.u ? 1 : 0);
    const l = hypot(x, z);
    if (l > 1) {
      x /= l;
      z /= l;
    }
    return { x, z };
  }
  /** Stay on the line between attacker and tail; raise the arms shortly after a real commit. */
  private botWish() {
    const s = this.s,
      d = this.cfg.difficulty,
      t = s.chain[s.chain.length - 1],
      k = { easy: 0.66, normal: 0.76, hard: 0.86 }[d] + (this.hunt ? { easy: 0.1, normal: 0.08, hard: 0.02 }[d] : 0);
    this.seen.push({ x: s.hawk.x, z: s.hawk.z });
    if (this.seen.length > { easy: 27, normal: 21, hard: 15 }[d]) this.seen.shift();
    const hk = this.seen[0];
    if (s.hawkPhase === 'dash') {
      this.botDelay += STEP;
      if (
        this.willBlock &&
        this.botDelay > { easy: 0.3, normal: 0.22, hard: 0.15 }[d] &&
        s.cool <= 0 &&
        hypot(s.hawk.x - s.hen.x, s.hawk.z - s.hen.z) < 1.9
      )
        this.block();
    } else {
      this.botDelay = this.bot() * 0.1;
      if (s.hawkPhase === 'telegraph' && s.hp <= STEP * 1.5)
        this.willBlock = this.bot() < { easy: 0.62, normal: 0.78, hard: 0.9 }[d];
    }
    const gx = hk.x - t.x,
      gz = hk.z - t.z,
      l = hypot(gx, gz) || 1,
      reach = Math.min(l - 0.7, 1.9),
      x = t.x + (gx / l) * reach - s.hen.x,
      z = t.z + (gz / l) * reach - s.hen.z,
      m = hypot(x, z);
    return m < 0.1 ? { x: 0, z: 0 } : { x: (x / Math.max(m, 0.5)) * k, z: (z / Math.max(m, 0.5)) * k };
  }
  protected step() {
    const s = this.s;
    s.pt += STEP;
    if (s.phase === 'over') {
      this.follow();
      if (s.pt > 2.2) this.next();
      return;
    }
    if (s.phase === 'intro') {
      if (s.pt > 1.4) {
        s.phase = 'play';
        s.pt = 0;
        this.emit('drum', { v: 0.8 });
      }
      return;
    }
    s.time += STEP;
    this.hud.time = Math.max(0, R.time - s.time);
    if (s.cool > 0) s.cool -= STEP;
    this.tired = Math.max(0, this.tired - STEP);
    if (s.blockT >= 0) {
      s.blockT += STEP;
      if (s.blockT > R.block + (this.cfg.assist && !this.henBot ? 0.2 : 0)) s.blockT = -1;
    }
    const w = this.wish(),
      h = s.hen,
      sp = R.hen * (s.blockT >= 0 ? 0.35 : 1);
    h.vx += clamp(w.x * sp - h.vx, -R.accel * STEP, R.accel * STEP);
    h.vz += clamp(w.z * sp - h.vz, -R.accel * STEP, R.accel * STEP);
    this.move(h, R.arena);
    h.yaw += wrapAngle(atan2(s.hawk.x - h.x, s.hawk.z - h.z) - h.yaw) * (1 - exp(-9 * STEP));
    this.follow();
    this.hawk();
    if (s.phase !== 'play') return;
    const tail = s.chain[s.chain.length - 1];
    s.danger = clamp(1 - (hypot(s.hawk.x - tail.x, s.hawk.z - tail.z) - 0.6) / 2.6, 0, 1);
    const wait = this.hunt ? this.tired / 1.25 : s.cool / R.cooldown;
    this.hud.meters = [
      { k: this.hunt ? 'pad.dash' : 'chab.blockMeter', v: 1 - clamp(wait, 0, 1), tone: wait > 0 ? 'info' : 'great' },
    ];
    if (this.live)
      [s.cool / R.cooldown, this.tired / 1.25].forEach((v, k) => {
        const i = k ? 1 - s.henOf : s.henOf;
        this.seats[i] = {
          ...this.seats[i],
          meters: [{ k: k ? 'pad.dash' : 'chab.blockMeter', v: 1 - clamp(v, 0, 1), tone: v > 0 ? 'info' : 'great' }],
        };
      });
    this.hud.extra = { blocks: s.blocks };
    if (s.time >= R.time) this.over(false);
  }
  private move(b: Body, lim: number) {
    b.x += b.vx * STEP;
    b.z += b.vz * STEP;
    const r = hypot(b.x, b.z);
    if (r > lim) {
      const nx = b.x / r,
        nz = b.z / r,
        o = b.vx * nx + b.vz * nz;
      b.x = nx * lim;
      b.z = nz * lim;
      if (o > 0) {
        b.vx -= nx * o;
        b.vz -= nz * o;
      }
    }
  }
  /** Each follower holds the waist ahead: fixed spacing, limited bend, and no passing through another body. */
  private follow() {
    const s = this.s;
    let px = s.hen.x,
      pz = s.hen.z,
      py = s.hen.yaw;
    s.chain.forEach((c, i) => {
      const ox = c.x,
        oz = c.z;
      let dx = c.x - px,
        dz = c.z - pz,
        l = hypot(dx, dz) || 1e-3;
      const back = py + Math.PI,
        off = wrapAngle(atan2(dx, dz) - back),
        lim = i === 0 ? 1.25 : 0.72;
      if (Math.abs(off) > lim) {
        const a = back + Math.sign(off) * lim,
          cur = back + off,
          k = cur + wrapAngle(a - cur) * 0.22;
        dx = sin(k);
        dz = cos(k);
        l = 1;
      }
      c.x = px + (dx / l) * R.space;
      c.z = pz + (dz / l) * R.space;
      for (let j = -1; j < i - 1; j++) {
        const o = j < 0 ? s.hen : s.chain[j],
          ex = c.x - o.x,
          ez = c.z - o.z,
          e = hypot(ex, ez) || 1e-3;
        if (e < 0.6) {
          c.x += (ex / e) * (0.6 - e);
          c.z += (ez / e) * (0.6 - e);
        }
      }
      const r = hypot(c.x, c.z);
      if (r > R.arena + 0.9) {
        c.x *= (R.arena + 0.9) / r;
        c.z *= (R.arena + 0.9) / r;
      }
      c.vx = (c.x - ox) / STEP;
      c.vz = (c.z - oz) / STEP;
      c.yaw = atan2(px - c.x, pz - c.z);
      px = c.x;
      pz = c.z;
      py = c.yaw;
    });
  }
  private hawk() {
    const s = this.s,
      k = s.hawk,
      h = s.hen,
      tail = s.chain[s.chain.length - 1],
      a = this.plan[this.ai % this.plan.length];
    s.hp += STEP;
    const face = atan2(tail.x - k.x, tail.z - k.z);
    let tx = 0,
      tz = 0,
      sp = 2.5;
    if (this.live || (this.hunt && !this.isBot(s.player))) {
      const w = this.handWish(this.live ? 1 - s.henOf : s.player),
        dash = s.hawkPhase === 'dash';
      if (dash && s.hp > 0.5) this.phase('circle');
      sp = dash ? 5.3 : (this.cfg.assist ? 3.5 : 3.15) * hypot(w.x, w.z);
      if (dash && !w.x && !w.z) {
        tx = sin(k.yaw);
        tz = cos(k.yaw);
      } else {
        tx = w.x;
        tz = w.z;
      }
    } else if (s.hawkPhase === 'circle') {
      s.dir = a.dir;
      const ang = atan2(k.x - h.x, k.z - h.z) + a.dir * 0.75,
        rr = R.circleR;
      tx = h.x + sin(ang) * rr - k.x;
      tz = h.z + cos(ang) * rr - k.z;
      if (s.hp > a.wait) this.phase('telegraph');
    } else if (s.hawkPhase === 'telegraph') {
      sp = 0.5;
      tx = -sin(face);
      tz = -cos(face);
      if (s.hp === STEP) {
        s.feint = a.feint;
        this.emit('telegraph', { i: a.dir, flag: a.feint });
        this.say('chab.watch');
      }
      if (s.hp > R.telegraph * (a.feint ? 0.8 : 1)) {
        if (a.feint) {
          s.dir = -a.dir as 1 | -1;
          this.emit('feint');
          this.phase('recover');
        } else {
          const side = face + a.dir * 0.5;
          this.aim = { x: k.x + sin(side), z: k.z + cos(side) };
          this.blocked = false;
          this.phase('dash');
          this.emit('dash', { p: 1 });
        }
      }
    } else if (s.hawkPhase === 'dash') {
      sp = a.speed;
      const swing = clamp(s.hp / (a.dash * 0.5), 0, 1),
        yaw = face + a.dir * 0.95 * (1 - swing);
      tx = sin(yaw);
      tz = cos(yaw);
      if (s.hp > a.dash + 0.3) this.phase('recover');
    } else {
      sp = 1.5;
      const ang = atan2(k.x - h.x, k.z - h.z);
      tx = h.x + sin(ang) * (R.circleR + 0.5) - k.x;
      tz = h.z + cos(ang) * (R.circleR + 0.5) - k.z;
      if (s.hp > R.recover * (s.feint ? 0.45 : 1)) {
        this.ai++;
        s.feint = false;
        this.phase('circle');
      }
    }
    const l = hypot(tx, tz) || 1,
      m = Math.min(1, l / 0.3);
    k.vx += ((tx / l) * sp * m - k.vx) * (1 - exp(-9 * STEP));
    k.vz += ((tz / l) * sp * m - k.vz) * (1 - exp(-9 * STEP));
    this.move(k, R.arena + 1.1);
    k.yaw +=
      wrapAngle(atan2((s.hawkPhase === 'dash' ? tail.x : h.x) - k.x, (s.hawkPhase === 'dash' ? tail.z : h.z) - k.z) - k.yaw) *
      (1 - exp(-10 * STEP));
    const dx = k.x - h.x,
      dz = k.z - h.z,
      d = hypot(dx, dz) || 1e-3,
      blocking = s.blockT >= 0,
      facing = Math.abs(wrapAngle(atan2(dx, dz) - h.yaw)) < 1.25;
    const rad = blocking && facing ? R.blockReach : R.bodyR + 0.28;
    if (d < rad) {
      k.x = h.x + (dx / d) * rad;
      k.z = h.z + (dz / d) * rad;
      const into = k.vx * (dx / d) + k.vz * (dz / d);
      if (into < 0) {
        k.vx -= (dx / d) * into;
        k.vz -= (dz / d) * into;
      }
      if (blocking && facing && s.hawkPhase === 'dash' && !this.blocked) {
        this.blocked = true;
        s.blocks++;
        if (this.live) this.stats[s.henOf].blocks++;
        else if (!this.hunt) this.stats[s.player].blocks++;
        k.vx = (dx / d) * 2.6;
        k.vz = (dz / d) * 2.6;
        this.phase(this.hunt || this.live ? 'circle' : 'recover');
        this.toast('chab.blocked', this.hunt ? 'info' : 'great', { n: s.blocks });
        if (this.live) [0, 1].forEach((i) => this.tell(i, 'chab.blocked', i === s.henOf ? 'great' : 'info', { n: s.blocks }));
        this.say(this.hunt ? 'chab.c.hawk' : 'chab.cue');
        this.emit('blocked', { p: s.player, x: (k.x + h.x) / 2, z: (k.z + h.z) / 2 });
      }
    }
    s.chain.forEach((c, i) => {
      if (i === s.chain.length - 1) return;
      const ex = k.x - c.x,
        ez = k.z - c.z,
        e = hypot(ex, ez) || 1e-3;
      if (e < 0.62) {
        k.x = c.x + (ex / e) * 0.62;
        k.z = c.z + (ez / e) * 0.62;
      }
    });
    // a tag needs reach to the last chick with the hen's body clear of the line
    const gx = tail.x - k.x,
      gz = tail.z - k.z,
      g = hypot(gx, gz),
      u = clamp(((h.x - k.x) * gx + (h.z - k.z) * gz) / (g * g || 1), 0, 1),
      clear = hypot(k.x + gx * u - h.x, k.z + gz * u - h.z) > R.bodyR * 0.8 || u <= 0 || u >= 1;
    s.gapLine = clear;
    if ((s.hawkPhase === 'dash' || this.hunt || this.live) && g < R.tagReach + (s.hawkPhase === 'dash' ? 0.18 : 0.08) && clear)
      this.over(true);
  }
  private phase(p: HawkPhase) {
    this.s.hawkPhase = p;
    this.s.hp = 0;
  }
  private over(caught: boolean) {
    const s = this.s;
    s.phase = 'over';
    s.pt = 0;
    s.caught = caught;
    this.hud.enabled = false;
    this.hud.meters = [];
    const sec = Math.round(Math.min(s.time, R.time) * 10) / 10;
    this.runs[s.henOf] = { time: sec, blocks: s.blocks };
    if (this.live) {
      const h = s.henOf;
      this.stats[h].tenths = Math.round(sec * 10);
      this.award(`run${h}`, h, sec);
      [0, 1].forEach((i) => this.seat(i, 'none', null, { meters: [] }));
      this.tell(h, caught ? 'chab.caught' : 'chab.safe', caught ? 'bad' : 'great', { s: sec.toFixed(1) });
      this.tell(1 - h, caught ? 'chab.c.got' : 'chab.c.kept', caught ? 'great' : 'info', { s: sec.toFixed(1) });
      this.emit(caught ? 'tail' : 'safe', { p: h });
      this.emit('roundEnd', { i: h });
      return;
    }
    if (this.hunt) {
      this.stats[1].tenths = Math.round(sec * 10);
      this.award('run1', 1, sec);
      this.toast(caught ? 'chab.c.got' : 'chab.c.kept', caught ? 'great' : 'info', { s: sec.toFixed(1) });
      this.say(null);
      this.emit(caught ? 'tail' : 'safe', { p: 1 });
      this.emit('roundEnd', { i: 1 });
      return;
    }
    this.stats[s.player].tenths = Math.round(sec * 10);
    this.award(`run${s.player}`, s.player, sec);
    if (!this.local && !this.both && this.runs[1] && !this.headless) this.award('bot', 1, this.runs[1].time);
    this.toast(caught ? 'chab.caught' : 'chab.safe', caught ? 'bad' : 'great', { s: sec.toFixed(1) });
    this.say(null);
    this.emit(caught ? 'tail' : 'safe', { p: s.player });
    this.emit('roundEnd', { i: s.player });
  }
  private next() {
    const s = this.s;
    if (this.headless) {
      this.done = true;
      return;
    }
    if (this.local && s.player === 0) {
      if (!this.pass(1, 'handoff.same', false)) this.begin(1);
      return;
    }
    if (this.both && !this.hunt) return this.begin(0, true);
    const r = this.runs,
      a = this.stats[this.viewer];
    if (r[1]) this.stats[1].blocks = r[1].blocks;
    this.finish({
      scores: this.hud.scores,
      stats: this.stats,
      statKey: 'chab.stat',
      unit: 'unit.seconds',
      record: r.map((x) => Math.round(x.time * 100) + x.blocks),
      tip:
        this.hunt && r[1].time > r[0].time
          ? 'chab.c.tipHawk'
          : a.blocks === 0
            ? 'chab.tipBlock'
            : a.pressed > a.blocks * 2 + 2
              ? 'chab.tipFeint'
              : r[0].time >= R.time
                ? 'chab.tipGood'
                : 'chab.tipStay',
      rank: (x, y) => (r[y]?.time ?? 0) - (r[x]?.time ?? 0) || (r[y]?.blocks ?? 0) - (r[x]?.blocks ?? 0),
    });
  }
}
