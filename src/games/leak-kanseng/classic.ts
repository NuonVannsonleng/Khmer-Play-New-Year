import { exp } from '../core/dmath';
import { TAU, clamp, rng, type Rng } from '../core/rng';
import { type Cmd, type Difficulty, STEP } from '../core/types';
import { RULES as R, nearest } from './rules';
import { LeakSim, type LeakState } from './sim';

/**
 * The hider's chase, both ways round. First you walk with the cloth; then you sit, and it may be left behind you.
 * Ours: three turns in each place, and the two running buttons.
 */
export const CLASSIC = {
  turns: 6,
  /** nobody may look behind them: this much of the path is out of sight */ blind: 0.62,
  walk: 0.86,
  getUp: 0.3,
  calm: 2.2,
} as const;
const RUN: Record<Difficulty, number> = { easy: 2.5, normal: 3.12, hard: 3.34 };
const FINDER: Record<Difficulty, number> = { easy: 5.6, normal: 7.1, hard: 7.6 };
export class LeakClassicSim extends LeakSim {
  declare private turn: number;
  declare private w: Rng;
  declare private dropAt: number;
  declare private fakes: number[];
  declare private cool: number;
  private get sitting() {
    return this.s.seated !== undefined;
  }
  protected override init() {
    this.bot = rng(this.cfg.seed, 'bot');
    this.w = rng(this.cfg.seed, 'walker');
    this.stats = this.cfg.players.map(() => ({ seats: 0, reclaims: 0, tags: 0, lead: 0, early: 0, hid: 0, caught: 0 }));
    this.botTotals = [];
    this.turn = 0;
    this.open();
    this.hud.rounds = this.local ? 8 : CLASSIC.turns;
    this.hud.roundUnit = 'hud.turn';
  }
  /** Alone: walk, sit, walk, sit. Sharing: each person does both before handing over. */
  private plan2(): { player: number; sit: boolean } {
    return this.local ? { player: (this.turn >> 1) % 2, sit: this.turn % 2 === 1 } : { player: 0, sit: this.turn % 2 === 1 };
  }
  private open() {
    const { player, sit } = this.plan2();
    this.begin(player, this.turn);
    this.hud.round = this.turn + 1;
    this.hud.meters = [];
    if (!sit) {
      this.say('leak.c.hide');
      return;
    }
    const s = this.s;
    s.seated = 0;
    s.walker = this.local ? 1 - player : 1;
    s.inHand = true;
    s.angle = 0.9 + this.w() * 1.2;
    this.cool = this.run = 0;
    // it is left behind you on the first, second or third time past; other seats may see a feint
    const pass = 1 + this.w.int(3);
    this.dropAt = TAU * pass + this.w.range(-0.1, 0.16);
    this.fakes = [];
    if (this.cfg.difficulty !== 'easy')
      for (let k = 1; k < pass * 8; k++)
        if (this.w() < (this.cfg.difficulty === 'hard' ? 0.26 : 0.14) && k % 8) this.fakes.push((k / 8) * TAU);
    this.hud.scheme = 'sit';
    this.say('leak.c.sit');
  }
  protected override onInput(p: number, c: Cmd) {
    if (!this.sitting) return super.onInput(p, c);
    const s = this.s;
    if (p !== s.player || this.isBot(p) || c.t !== 'down') return;
    if (c.k === 'act' && (s.phase === 'walk' || s.phase === 'away')) this.call();
    else if ((c.k === 'left' || c.k === 'right') && s.phase === 'chase') this.foot(c.k);
  }
  /** "It is behind me!" Calling too early costs a moment, and nothing else. */
  private call() {
    const s = this.s;
    if (this.cool > 0) return;
    if (s.phase === 'walk') {
      this.cool = CLASSIC.calm;
      this.stats[s.player].early++;
      this.toast('leak.c.early', 'info');
      this.emit('warn', { i: 0 });
      return;
    }
    s.noticedAt = s.sinceDrop;
    s.phase = 'chase';
    s.pt = 0;
    s.inHand = false;
    this.footT = -1;
    const walker = s.angle;
    s.chaser = { angle: s.scarf!.angle, gap: 0 };
    // from here the player's feet drive the chaser
    this.run = 0;
    s.angle = walker;
    this.hud.scheme = 'sprint';
    this.say('leak.c.chase');
    this.emit('notice', { i: s.target });
  }
  declare private run: number;
  protected override chaseSpeed() {
    return FINDER[this.cfg.difficulty];
  }
  protected override foot(k: 'left' | 'right') {
    if (!this.sitting) return super.foot(k);
    const s = this.s;
    if (k !== s.nextFoot) {
      this.run = Math.max(1.6, this.run - 0.5);
      this.emit('stumble', { p: s.player });
      return;
    }
    const gap = this.footT < 0 ? 0.25 : s.pt - this.footT;
    this.footT = s.pt;
    s.nextFoot = k === 'left' ? 'right' : 'left';
    this.run = Math.min(R.runMax, Math.max(this.run, 2.4) + (gap < 0.09 ? 0.05 : 0.36));
    this.emit('step', { p: s.player, v: 1 });
  }
  protected override step() {
    if (!this.sitting) return super.step();
    const s = this.s;
    s.pt += STEP;
    this.cool = Math.max(0, this.cool - STEP);
    if (s.phase === 'ready') {
      if (s.pt > 1.2) {
        s.phase = 'walk';
        s.pt = 0;
      }
      return;
    }
    if (s.phase === 'end') {
      if (s.pt > 2.3) this.next();
      return;
    }
    const d = this.cfg.difficulty;
    if (s.phase !== 'chase') {
      const was = s.angle;
      s.speed += (R.jog * CLASSIC.walk - s.speed) * (1 - exp(-9 * STEP));
      s.angle += (s.speed * STEP) / R.path;
      if (s.phase === 'walk') {
        for (const f of this.fakes) if (was < f && s.angle >= f) this.emit('fake', { i: nearest(f).i });
        if (s.angle >= this.dropAt) {
          s.phase = 'away';
          s.pt = s.sinceDrop = 0;
          s.target = 0;
          s.scarf = { on: 0, angle: Math.round(this.dropAt / TAU) * TAU };
          this.emit('hiddenDrop');
        }
      } else {
        s.sinceDrop += STEP;
        const gone = s.angle - s.scarf!.angle;
        // the empty hand comes into view only once the walker has passed out of the blind arc
        if (gone > CLASSIC.blind) s.inHand = false;
        if (this.isBot(s.player) && s.sinceDrop > 1.5) this.call();
        if (gone >= TAU - 0.12) return this.end('reclaim');
      }
      this.hud.meters = [];
      return;
    }
    const c = s.chaser!;
    if (this.isBot(s.player) && (this.footT < 0 || s.pt - this.footT > 0.2)) this.foot(s.nextFoot);
    const flee = RUN[d] * (this.cfg.assist ? 0.88 : 1);
    s.speed += (flee - s.speed) * (1 - exp(-4 * STEP));
    s.angle += (s.speed * STEP) / R.path;
    this.run = Math.max(1.6, this.run - 0.95 * STEP);
    if (s.pt > CLASSIC.getUp) c.angle += (this.run * STEP) / R.path;
    c.gap = (s.angle - c.angle) * R.path;
    s.seatLeft = TAU - (s.angle - s.scarf!.angle);
    this.hud.meters = [
      { k: 'leak.lead', v: clamp(c.gap / 7, 0, 1), tone: c.gap < 1.6 ? 'great' : 'info' },
      { k: 'leak.home', v: clamp(1 - s.seatLeft / TAU, 0, 1), tone: 'bad' },
    ];
    if (c.gap < R.tagGap) return this.end('tagged');
    if (s.seatLeft <= 0.03) this.end('seat');
  }
  protected override end(r: NonNullable<LeakState['result']>) {
    const s = this.s,
      S = this.stats[s.player],
      sit = this.sitting,
      mine = sit ? r === 'tagged' : r === 'seat' || r === 'reclaim';
    s.result = r;
    s.phase = 'end';
    s.pt = 0;
    this.hud.enabled = false;
    this.hud.meters = [];
    if (mine) S[sit ? 'caught' : 'hid']++;
    const to = mine ? s.player : this.local ? -1 : 1;
    if (to >= 0) this.award(`turn${this.turn}`, to, 1);
    this.toast(
      sit
        ? r === 'tagged'
          ? 'leak.c.caught'
          : r === 'seat'
            ? 'leak.c.away'
            : 'leak.c.missed'
        : r === 'reclaim'
          ? 'leak.c.reclaim'
          : r === 'seat'
            ? 'leak.c.seat'
            : r === 'tagged'
              ? 'leak.c.tagged'
              : 'leak.lapsOut',
      mine ? 'great' : 'bad',
      { s: (s.noticedAt ?? 0).toFixed(1), pts: 1 },
    );
    if (!sit && r === 'tagged' && this.stats[1] && !this.local) this.stats[1].caught++;
    if (sit && r !== 'tagged' && this.stats[1] && !this.local) this.stats[1].hid++;
    this.say(null);
    this.emit(r, { p: s.player, i: s.target });
    this.emit('roundEnd', { i: this.turn });
  }
  protected override next() {
    const was = this.plan2().player;
    this.turn++;
    if (this.turn >= this.hud.rounds) {
      const a = this.stats[0];
      this.finish({
        scores: this.hud.scores,
        stats: this.stats,
        statKey: 'leak.c.stat',
        unit: 'unit.points',
        record: [...this.hud.scores],
        tip: a.caught < 2 ? 'leak.c.tipSit' : a.hid < 2 ? 'leak.tipCalm' : 'leak.tipGood',
      });
      return;
    }
    const to = this.plan2().player;
    if (to !== was && this.pass(to, 'handoff.same', false)) return;
    this.open();
  }
  protected override onReady() {
    this.open();
  }
}
