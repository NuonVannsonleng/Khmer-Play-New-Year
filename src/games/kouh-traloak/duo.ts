import { BaseSim } from '../core/base';
import type { Cmd, GameEvent, Hud, MatchConfig, Outcome } from '../core/types';
import { RaceSim } from './race';
import { KouhSim, type KouhState } from './sim';

/** Two people on two phones, side by side on the same course. Neither can touch the other, so each has a match of their own. */
export class DuoSim extends BaseSim<KouhState> {
  private lanes: (KouhSim | RaceSim)[];
  constructor(c: MatchConfig) {
    super(c);
    const solo = (i: number): MatchConfig => ({ ...c, online: false, live: false, players: [c.players[i]] });
    this.lanes = [0, 1].map((i) => (c.variant === 'race' ? new RaceSim(solo(i)) : new KouhSim(solo(i))));
    this.init();
  }
  get claps() {
    return this.cfg.variant === 'claps' || this.cfg.variant === 'classic';
  }
  get classic() {
    return this.cfg.variant === 'classic';
  }
  protected init() {
    this.lanes.forEach((l) => l.tick && l.reset());
    Object.assign(this.hud, { rounds: 1, round: 1, roundUnit: 'hud.turn' });
  }
  snapshot(): KouhState {
    const v = this.viewer,
      a = this.lanes[v].snapshot(),
      b = this.lanes[1 - v].snapshot();
    const lead =
      this.cfg.variant === 'race' ? (x: KouhState, y: KouhState) => (x.over && (!y.over || x.time <= y.time) ? 1 : 0) : null;
    return {
      ...a,
      player: v,
      me: lead ? { ...a.me, score: lead(a, b) } : a.me,
      rival: lead ? { ...b.me, score: lead(b, a) } : b.me,
      rivalIndex: 1 - v,
    };
  }
  override look(): Hud {
    const l = this.lanes[this.viewer],
      waits = !this.done && l.done;
    return {
      ...l.hud,
      turn: this.viewer,
      round: 1,
      rounds: 1,
      scores: this.hud.scores,
      target: null,
      caption: waits ? { k: 'net.almost' } : l.hud.caption,
    };
  }
  protected onInput(p: number, c: Cmd) {
    if (!this.lanes[p].done) this.lanes[p].input(0, c);
  }
  protected step() {
    this.lanes.forEach((l, i) => {
      if (l.done) return;
      for (const { id, tick, type, ...d } of l.fixedStep()) {
        void id;
        void tick;
        if (type !== 'matchEnd' && type !== 'roundEnd' && type !== 'score') this.emit(type, { ...d, p: i });
      }
    });
    this.hud.scores = this.lanes.map((l) => l.hud.scores[0]);
    if (!this.lanes.every((l) => l.done)) return;
    this.emit('roundEnd', { i: 0 });
    const o = this.lanes.map((l) => l.outcome()!);
    this.finish({
      scores: o.map((x) => x.scores[0]),
      stats: o.map((x) => x.stats[0]),
      record: o.map((x) => x.record[0]),
      statKey: o[0].statKey,
      unit: o[0].unit,
      tip: o[this.viewer].tip,
      rank: (x, y) => o[y].record[0] - o[x].record[0],
    } satisfies Omit<Outcome, 'winners' | 'tie'> & { rank: (a: number, b: number) => number });
  }
  /** The other person's knocks are heard as the friend's; their slips and multipliers stay with them. */
  override fixedStep(): GameEvent[] {
    return super.fixedStep().flatMap((e) => {
      if (e.p === this.viewer || e.p === undefined || e.type === 'matchEnd') return [e];
      if (e.type === 'knock') return [{ ...e, type: 'rivalKnock', flag: true }];
      return [];
    });
  }
  override save() {
    const lanes = this.lanes;
    this.lanes = [];
    const base = super.save();
    this.lanes = lanes;
    return { base, lanes: lanes.map((l) => l.save()), hud: (base as { hud: Hud }).hud };
  }
  override load(saved: unknown) {
    const s = saved as { base: unknown; lanes: unknown[] },
      lanes = this.lanes;
    super.load(s.base);
    this.lanes = lanes;
    lanes.forEach((l, i) => l.load(s.lanes[i]));
  }
}
