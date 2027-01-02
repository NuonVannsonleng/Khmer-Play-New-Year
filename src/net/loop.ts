import type { BaseSim } from '@/games/core/base';
import { fingerprint } from '@/games/core/state';
import { type Cmd, type GameEvent, STEP } from '@/games/core/types';

/**
 * One match on two or more phones. Everybody runs the same rules from the same seed; only button presses travel.
 *
 * Taking turns: the person playing never waits. The others replay a moment behind, as the presses arrive.
 * Both at once ("live"): everyone runs ahead on their own presses. When an earlier press from the other phone
 * arrives, the match steps back to that moment and quickly plays forward again.
 */
export interface Packet {
  /** how many presses were sent before these */ n: number;
  /** every press before this step has been sent */ head: number;
  c: [number, Cmd][];
  /** step and fingerprint, now and then */ h?: [number, number];
}
interface Press {
  t: number;
  p: number;
  c: Cmd;
  /** order within one person's presses */ n: number;
  /** not a press: this person went away */ gone?: boolean;
}
const KEEP = 4,
  /** presses in one message */ MOST = 200,
  /** live: how far ahead of the other phone we dare to guess, and with a crowd */ GUESS = 36,
  CROWD = 66,
  CHECK = 120;

export class NetLoop {
  acc = 0;
  clock = 0;
  /** seconds spent waiting for the other phone */ stalled = 0;
  desync = false;
  private presses: Press[] = [];
  /** turn-taking: each person's presses not yet given to the match */ private lines: Press[][];
  private sent = 0;
  /** the step at which this phone took its turn */ private taken = -1;
  private mine: Press[] = [];
  private got: number[];
  private conf: number[];
  private heardAt: number[];
  private saves: { t: number; s: unknown }[] = [];
  private told: { t: number; key: string }[] = [];
  private marks = new Map<number, number>();
  private theirs = new Map<number, number>();
  private newMark: [number, number] | null = null;
  private since = 0;
  /** a crowd never waits for one person's menu, once the match is under way */ private rolling = false;
  private now = 0;
  private queue: { due: number; cmd: Cmd }[] = [];
  /** one-way delay in seconds, measured by the connection */ delay = 0.05;
  /** live: the earliest step that a late press has changed */ private back = Infinity;
  /** who went away, and the step they got to */ private left = new Map<number, number>();
  /** turn-taking: gone, but it has not been their turn yet */ private quit = new Set<number>();
  constructor(
    readonly sim: BaseSim<unknown>,
    readonly me: number,
    readonly people: number[],
  ) {
    const n = sim.cfg.players.length;
    this.got = Array<number>(n).fill(0);
    this.conf = Array.from({ length: n }, (_, i) => (people.includes(i) && i !== me ? 0 : Infinity));
    this.heardAt = Array<number>(n).fill(0);
    this.lines = Array.from({ length: n }, () => []);
    sim.viewer = me;
  }
  private get live() {
    return this.sim.live;
  }
  private get others() {
    return this.people.filter((p) => p !== this.me && !this.left.has(p));
  }
  private get sure() {
    return Math.min(...this.others.map((p) => this.conf[p]));
  }
  /** The result can no longer change. */
  get final() {
    return this.sim.done && (!this.live || (this.back >= this.sim.tick && this.sure >= this.sim.tick));
  }
  /** Who everyone is waiting for, if anyone. */
  get waiting(): number | null {
    if (this.stalled < 0.6 || !this.others.length) return null;
    return this.live ? this.others.reduce((a, b) => (this.conf[a] <= this.conf[b] ? a : b)) : this.sim.hud.turn;
  }
  get canAct() {
    return this.live || (this.sim.handoff ? this.sim.handoff.to === this.me : this.sim.hud.turn === this.me);
  }
  /** A press on this phone. `since` is how many seconds after the last frame it happened. */
  press(cmd: Cmd, since = 0) {
    if (this.sim.done || !this.canAct) return;
    if (this.sim.handoff) {
      if (cmd.t === 'ready') {
        this.log(cmd);
        this.taken = this.sim.tick;
      }
    } else if (cmd.t === 'down' || cmd.t === 'up' || cmd.t === 'drag')
      this.queue.push({ due: this.clock + this.acc + since, cmd });
    // at least one step between taking the turn and giving it away: the others count on that
    else if (this.taken === this.sim.tick) this.queue.push({ due: this.clock + this.acc, cmd });
    else this.log(cmd);
  }
  private log(cmd: Cmd) {
    // exactly what the other phone will read, down to the sign of zero
    const c = JSON.parse(JSON.stringify(cmd)) as Cmd,
      x = { t: this.sim.tick, p: this.me, c, n: this.mine.length };
    this.mine.push(x);
    this.insert(x);
  }
  private insert(x: Press) {
    if (!this.live) {
      this.lines[x.p].push(x);
      return;
    }
    let i = this.presses.length;
    while (i > 0) {
      const y = this.presses[i - 1];
      if (y.t < x.t || (y.t === x.t && (y.p < x.p || (y.p === x.p && y.n < x.n)))) break;
      i--;
    }
    this.presses.splice(i, 0, x);
  }
  /** Let go of every button, for pauses and lost focus. */
  release() {
    this.queue = [];
    if (!this.canAct || this.sim.handoff || this.sim.done) return;
    for (const k of ['left', 'right', 'up', 'down', 'alt'] as const) this.log({ t: 'up', k });
    this.log({ t: 'axis', x: 0, y: 0 });
  }
  /** What the others have not been told yet. */
  packet(): Packet {
    const h = this.sim.handoff,
      // once the turn is passed on, nothing more can come from here at this step, so the others may take it
      head = this.sim.tick + (h && h.to !== this.me ? 1 : 0),
      all = this.mine.slice(this.sent, this.sent + MOST),
      c = all.map((x) => [x.t, x.c] as [number, Cmd]),
      more = this.sent + all.length < this.mine.length,
      out: Packet = { n: this.sent, head: more ? all[all.length - 1].t : head, c };
    this.sent += all.length;
    if (this.newMark) out.h = this.newMark;
    this.newMark = null;
    return out;
  }
  /** After a dropped connection, start again from what the other phone already has. */
  resend(have: number) {
    this.sent = Math.min(this.sent, have);
  }
  has(p: number) {
    return this.got[p];
  }
  get said() {
    return this.sent;
  }
  /** Late presses only mark the step they belong to. The next frame corrects everything at once. */
  receive(p: number, k: Packet) {
    if (!this.others.includes(p) || k.n > this.got[p]) return;
    k.c.slice(this.got[p] - k.n).forEach(([t, c]) => {
      this.insert({ t, p, c, n: this.got[p]++ });
      this.back = Math.min(this.back, t);
    });
    this.conf[p] = Math.max(this.conf[p], k.head);
    this.heardAt[p] = this.now;
    if (k.h) this.theirs.set(...k.h);
    this.compare();
  }
  /** Somebody went away. `k` is everything they ever said, so that every phone hands over at the same step. */
  gone(p: number, k: Packet) {
    if (!this.others.includes(p)) return;
    if (k.n > this.got[p]) {
      this.desync = true;
      return;
    }
    this.receive(p, k);
    this.left.set(p, k.head);
    this.conf[p] = Infinity;
    if (this.live) {
      this.insert({ t: k.head, p, c: { t: 'ready' }, n: 1e9, gone: true });
      this.back = Math.min(this.back, k.head);
    } else this.quit.add(p);
  }
  private correct(): GameEvent[] {
    const from = this.back;
    this.back = Infinity;
    return this.live && from < this.sim.tick ? this.rewind(from) : [];
  }
  private step(): GameEvent[] {
    const t = this.sim.tick;
    if (this.live) {
      if (t % KEEP === 0 && this.saves.at(-1)?.t !== t) {
        this.saves.push({ t, s: this.sim.save() });
        // nothing before the last sure step can be asked for again
        while (this.saves.length > 2 && this.saves[1].t <= Math.min(this.sure, t - CHECK)) this.saves.shift();
      }
      for (const x of this.at(t))
        if (x.gone) this.sim.leave(x.p);
        else this.sim.input(x.p, x.c);
    }
    return this.sim.fixedStep();
  }
  private at(t: number) {
    let i = this.presses.length;
    while (i > 0 && this.presses[i - 1].t >= t) i--;
    const out: Press[] = [];
    for (; i < this.presses.length && this.presses[i].t === t; i++) out.push(this.presses[i]);
    return out;
  }
  /** Turn-taking: only the person whose turn it is gets heard, so the order is the same on every phone. */
  private give(t: number) {
    for (let guard = 0; guard < 500; guard++) {
      const h = this.sim.handoff,
        who = h ? h.to : this.sim.hud.turn,
        line = this.lines[who];
      if (this.quit.has(who) && t >= this.left.get(who)! && !(line.length && line[0].t <= t)) {
        this.quit.delete(who);
        this.sim.leave(who);
        continue;
      }
      if (!line?.length || line[0].t > t) return;
      const x = line.shift()!;
      // a finger lifted just after the turn had passed on
      if (x.t === t) this.sim.input(x.p, x.c);
    }
  }
  private rewind(to: number): GameEvent[] {
    const head = this.sim.tick;
    let i = this.saves.length - 1;
    while (i > 0 && this.saves[i].t > to) i--;
    const from = this.saves[i];
    if (!from || from.t > to) {
      this.desync = true;
      return [];
    }
    this.saves.length = i;
    this.sim.load(from.s);
    const out: GameEvent[] = [];
    while (this.sim.tick < head && !this.sim.done) out.push(...this.fresh(this.step()));
    return out;
  }
  /** Something already shown must not be shown twice, even if the correction moved it a little. */
  private fresh(ev: GameEvent[]) {
    return ev.filter((e) => {
      const key = `${e.type}|${e.p}|${e.type === 'roundEnd' || e.type === 'score' ? e.i : ''}`,
        i = this.told.findIndex((x) => x.key === key && Math.abs(x.t - e.tick) <= (e.type === 'matchEnd' ? 1e9 : 8));
      if (i >= 0) {
        if (this.told[i].t !== e.tick) this.told[i].t = e.tick;
        return false;
      }
      this.told.push({ t: e.tick, key });
      return true;
    });
  }
  private mark() {
    const t = this.sim.tick;
    if (!this.live) {
      if (t % CHECK === 0 && !this.marks.has(t)) this.stamp(t, this.sim.snapshot(), this.sim.hud.scores);
      return;
    }
    const sure = Math.min(this.sure, t);
    for (const { t: k, s } of this.saves)
      if (k % CHECK === 0 && k <= sure && !this.marks.has(k)) {
        const x = s as { s?: unknown; hud: { scores: number[] } };
        this.stamp(k, x.s ?? x, x.hud.scores);
      }
  }
  private stamp(t: number, s: unknown, scores: number[]) {
    const f = fingerprint([s, scores]);
    this.marks.set(t, f);
    this.newMark = [t, f];
    this.compare();
  }
  private compare() {
    for (const [t, f] of this.theirs)
      if (this.marks.has(t)) {
        if (this.marks.get(t) !== f) this.desync = true;
        this.theirs.delete(t);
      }
  }
  /** How fast to run, so that two live phones stay level and a watcher keeps a small reserve. */
  private rate() {
    if (this.live) {
      if (!this.others.length) return 1;
      const ahead = this.others.map((p) => this.sim.tick - (this.conf[p] + (this.now - this.heardAt[p] + this.delay) / STEP));
      const a = Math.max(...ahead);
      return 1 - Math.max(-0.12, Math.min(0.12, a * 0.02));
    }
    const who = this.sim.hud.turn;
    if (who === this.me || !this.others.includes(who)) return 1;
    const spare = this.conf[who] - this.sim.tick;
    return spare > 90 ? 6 : 1 + Math.max(-0.35, Math.min(0.5, (spare - 7) * 0.04));
  }
  private may() {
    const t = this.sim.tick;
    if (this.sim.done) return false;
    if (this.live) return t - this.sure < (this.people.length > 4 ? CROWD : GUESS);
    if (this.sim.handoff) return false;
    return this.conf[this.sim.hud.turn] > t;
  }
  /** Presses that happened before the end of the coming step now belong to it. */
  private hear(latency: number) {
    if (!this.queue.length || (!this.live && this.taken === this.sim.tick)) return;
    const end = this.clock + STEP,
      due = this.queue.filter((q) => q.due <= end);
    this.queue = this.queue.filter((q) => q.due > end);
    for (const { due: at, cmd } of due)
      if (this.canAct && !this.sim.handoff)
        this.log(cmd.t === 'down' || cmd.t === 'up' ? { ...cmd, ago: end - at + latency } : cmd);
  }
  /** Run what this frame owes. `active` is false while this phone is paused or counting down. */
  frame(dt: number, active: boolean, o: { speed?: number; latency?: number; onTick?: () => void } = {}): GameEvent[] {
    this.now += dt;
    const out = this.correct();
    if (this.sim.handoff) {
      this.give(this.sim.tick);
      if (this.sim.handoff) {
        this.acc = 0;
        this.stalled = this.sim.handoff.to === this.me ? 0 : this.stalled + dt;
        return out;
      }
    }
    if (active) this.rolling = this.people.length > 2;
    // turn-taking: a paused watcher keeps following, so nobody has to wait for them
    if (!active && !this.rolling && (this.live || this.sim.hud.turn === this.me)) {
      this.acc = 0;
      return out;
    }
    const speed = (o.speed ?? 1) * this.rate();
    this.acc += Math.min(dt, 0.12) * speed;
    let n = 0;
    const cap = Math.ceil(8 * Math.max(1, speed));
    while (this.acc >= STEP - 1e-9 && n < cap) {
      this.hear(o.latency ?? 0);
      if (!this.live) this.give(this.sim.tick);
      if (!this.may()) {
        this.acc = 0;
        if (!this.sim.done) this.stalled += dt;
        return out;
      }
      this.acc -= STEP;
      this.clock += STEP;
      n++;
      this.stalled = 0;
      const ev = this.step();
      out.push(...(this.live ? this.fresh(ev) : ev));
      this.mark();
      o.onTick?.();
      if (this.sim.done || this.sim.handoff) {
        this.acc = 0;
        break;
      }
    }
    if (n >= cap) this.acc = 0;
    return out;
  }
}
