import { cos, hypot, sin } from '../core/dmath';
import { counts, FestSim } from '../core/fest';
import { TAU, wrapAngle } from '../core/rng';
import { type Btn, type MatchConfig, STEP } from '../core/types';

/** Dance round the stools. When the music stops, grab one. There is always one stool too few. */
export const RAM = {
  dancers: 5,
  ring: 1.95,
  seats: 0.78,
  pace: 0.62,
  dash: 3.3,
  /** how long the music plays */ music: [3.2, 7.4] as [number, number],
  early: 0.9,
  /** after this long, anyone still standing goes by themselves */ wait: 4.5,
} as const;
export interface Dancer {
  a: number;
  x: number;
  z: number;
  /** stool it runs for, or sits on */ go: number;
  seat: number;
  out: number;
  lock: number;
  react: number;
  /** -1 slower, 1 faster */ lean: number;
}
export interface RamState {
  phase: 'dance' | 'grab' | 'seated' | 'over';
  pt: number;
  stop: number;
  round: number;
  beat: number;
  d: Dancer[];
  /** angle of every stool still standing */ stools: number[];
  taken: number[];
  lost: number;
  /** friends without a stool this time */ outs: number[];
}
export class RamSim extends FestSim<RamState> {
  readonly dancers: number;
  /** the ring people dance on, and the one the stools stand on */ readonly ring: number;
  readonly inner: number;
  constructor(c: MatchConfig) {
    super(c);
    this.dancers = Math.max(RAM.dancers, c.players.length);
    this.ring = Math.max(RAM.ring, this.dancers * 0.235);
    this.inner = Math.max(RAM.seats, (this.dancers - 1) * 0.125);
    this.init();
  }
  protected blank() {
    return { rounds: 0, early: 0 };
  }
  protected begin() {
    this.s = {
      phase: 'dance',
      pt: 0,
      stop: 0,
      round: 0,
      beat: 0,
      lost: -1,
      outs: [],
      d: Array.from({ length: this.dancers }, (_, i) => ({
        a: (i / this.dancers) * TAU,
        x: 0,
        z: 0,
        go: -1,
        seat: -1,
        out: 0,
        lock: 0,
        react: 0,
        lean: 0,
      })),
      stools: [],
      taken: [],
    };
    this.hud.roundUnit = 'hud.round';
    let n = this.dancers,
      r = 0;
    while (n > 1) {
      n -= this.fewer(n);
      r++;
    }
    this.hud.rounds = r;
    this.music();
  }
  private get inn() {
    return this.s.d.filter((d) => !d.out).length;
  }
  /** With many dancers several stools go at once, so nobody waits long for the end. */
  private fewer(n: number) {
    return n > 5 ? Math.max(1, Math.round(n * 0.22)) : 1;
  }
  private radius() {
    const n = this.s.stools.length;
    return n === 1 ? 0 : Math.max(RAM.seats, n * 0.125);
  }
  private music() {
    const s = this.s,
      n = this.inn - this.fewer(this.inn);
    s.round++;
    s.phase = 'dance';
    s.pt = 0;
    s.stop = this.env.range(...RAM.music);
    s.stools = Array.from({ length: n }, (_, i) => (n === 1 ? 0 : (i / n) * TAU));
    s.taken = s.stools.map(() => -1);
    let k = 0;
    for (const d of s.d) {
      if (d.out) continue;
      // back into an even ring, in the same order
      if (d.seat >= 0 || s.round === 1) d.a = (k / this.inn) * TAU + 0.3;
      k++;
      Object.assign(d, { go: -1, seat: -1, lock: 0 });
      d.react = this.bot.range(...this.skill.react);
      if (this.bot() < this.skill.slip) d.react += 0.35;
    }
    this.hud.round = s.round;
    this.s.d.forEach((d, i) => this.ctl(i, d.out ? 'none' : 'dance', d.out ? 'ram.watch' : 'ram.dance'));
    this.emit('music', { flag: true });
  }
  protected press(i: number, k: Btn) {
    const s = this.s,
      d = s.d[i];
    if (k !== 'act' || d.out || d.seat >= 0 || d.go >= 0 || d.lock > 0) return;
    if (s.phase === 'dance') {
      d.lock = RAM.early;
      this.stats[i].early++;
      this.note(i, 'ram.early', 'bad');
      this.emit('slip', { p: i });
    } else if (s.phase === 'grab') this.run(i);
  }
  /** The nearest stool nobody sits on yet. */
  private run(i: number) {
    const s = this.s,
      d = s.d[i];
    let best = -1,
      bd = 99;
    s.stools.forEach((a, k) => {
      if (s.taken[k] >= 0) return;
      const r = this.radius(),
        m = hypot(sin(a) * r - d.x, cos(a) * r - d.z);
      if (m < bd) {
        bd = m;
        best = k;
      }
    });
    d.go = best;
    if (best >= 0) this.emit('dash', { p: i });
  }
  spot(k: number): [number, number] {
    const s = this.s,
      r = this.radius();
    return [sin(s.stools[k]) * r, cos(s.stools[k]) * r];
  }
  protected step() {
    const s = this.s;
    s.pt += STEP;
    if (s.phase === 'over') {
      if (s.pt > 2.4) this.close();
      return;
    }
    for (const [i, d] of s.d.entries()) {
      if (d.out) continue;
      d.lock = Math.max(0, d.lock - STEP);
      if (s.phase === 'dance') {
        const k = this.hand(i) ? this.dir(i)[0] : d.lean;
        // nobody may push past the person in front
        const ahead = Math.min(...s.d.filter((o) => o !== d && !o.out).map((o) => (wrapAngle(o.a - d.a) + TAU) % TAU || TAU));
        const v =
          ((RAM.pace * RAM.ring) / this.ring) *
          (1 + 0.55 * k) *
          (ahead < ((0.5 * RAM.ring) / this.ring) * (this.dancers > 9 ? 0.45 : 1) ? 0.35 : 1);
        d.a = (d.a + v * STEP * (d.lock > 0 ? 0.3 : 1)) % TAU;
        d.x = sin(d.a) * this.ring;
        d.z = cos(d.a) * this.ring;
      } else if (s.phase === 'grab' && d.seat < 0) {
        if (!this.hand(i) && d.go < 0 && s.pt > d.react) this.run(i);
        if (d.go >= 0 && s.taken[d.go] >= 0) this.run(i);
        // two people who both stand still would wait forever, so their feet take over
        if (d.go < 0 && s.pt > RAM.wait) this.run(i);
        if (d.go < 0) continue;
        const [x, z] = this.spot(d.go),
          m = hypot(x - d.x, z - d.z),
          go = RAM.dash * STEP;
        if (m <= 0.2 + go) {
          Object.assign(d, { x, z, seat: d.go });
          s.taken[d.go] = i;
          this.emit('seat', { p: i, i: d.go });
          this.ctl(i, 'none', 'ram.safe');
          this.note(i, 'ram.got', 'great');
        } else {
          d.x += ((x - d.x) / m) * go;
          d.z += ((z - d.z) / m) * go;
        }
      }
    }
    if (s.phase === 'dance') {
      if (Math.floor(s.pt * 1.9) > s.beat) this.emit('beat', { i: Math.floor(s.pt * 1.9) });
      s.beat = Math.floor(s.pt * 1.9);
      if (s.pt >= s.stop) {
        s.phase = 'grab';
        s.pt = 0;
        s.beat = 0;
        this.emit('music', { flag: false });
        s.d.forEach((d, i) => !d.out && this.ctl(i, 'dance', 'ram.grab'));
      }
    } else if (s.phase === 'grab' && s.taken.every((t) => t >= 0)) {
      s.outs = s.d.map((_, i) => i).filter((i) => !s.d[i].out && s.d[i].seat < 0);
      s.lost = s.outs[0];
      s.phase = 'seated';
      s.pt = 0;
      for (const k of s.outs) {
        s.d[k].out = s.round;
        this.ctl(k, 'none', 'ram.watch');
        this.note(k, 'ram.out', 'bad');
        this.emit('out', { p: k });
      }
      s.d.forEach((d, i) => {
        if (d.out || !counts(this, i) || i >= this.cfg.players.length) return;
        this.stats[i].rounds++;
        this.award(`r${s.round}-${i}`, i, 1);
      });
    } else if (s.phase === 'seated' && s.pt > 1.7) {
      const people = this.hands;
      if (this.inn === 1 || (people.length && people.every((i) => s.d[i].out))) {
        s.phase = 'over';
        s.pt = 0;
        const w = this.inn === 1 ? s.d.findIndex((d) => !d.out) : -1;
        this.all('none', null);
        this.cfg.players.forEach((_, i) => this.note(i, i === w ? 'ram.won' : 'ram.lost', i === w ? 'great' : 'info'));
        this.emit('win', { p: w });
        this.emit('roundEnd');
      } else this.music();
    }
  }
  private close() {
    if (this.another()) return;
    this.finish({
      scores: this.hud.scores,
      stats: this.stats,
      statKey: 'ram.stat',
      unit: 'unit.rounds',
      record: [...this.hud.scores],
      tip: 'ram.tip',
      rank: (a, b) => this.hud.scores[b] - this.hud.scores[a] || this.stats[a].early - this.stats[b].early,
    });
  }
}
