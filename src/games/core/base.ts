import type { CopyKey } from '@/i18n/en';
import { copy } from './state';
import type { Cmd, GameEvent, Handoff, Hud, MatchConfig, Msg, Outcome, Params, Scheme, Sim, Tone } from './types';

const freshHud = (n: number): Hud => ({
  practice: false,
  turn: 0,
  round: 1,
  rounds: 1,
  roundUnit: 'hud.round',
  scores: Array<number>(n).fill(0),
  time: null,
  caption: null,
  toast: null,
  scheme: 'none',
  enabled: false,
  meters: [],
  hearts: null,
  wind: null,
  target: null,
  choices: null,
  extra: {},
});

/** Shared bookkeeping: unique events, one-shot scoring, private handoffs. Rules live in the mode's own class. */
export abstract class BaseSim<S> implements Sim<S> {
  tick = 0;
  hud: Hud;
  handoff: Handoff | null = null;
  done = false;
  protected events: GameEvent[] = [];
  private eid = 0;
  private tid = 0;
  private scored = new Set<string>();
  protected result: Outcome | null = null;
  viewer = 0;
  /** live matches: what each person sees instead of the shared interface */ protected seats: Partial<Hud>[] = [];
  /** people who went away: the computer plays for them */ private away: number[] = [];
  constructor(readonly cfg: MatchConfig) {
    this.hud = freshHud(cfg.players.length);
  }
  protected get t() {
    return this.tick / 60;
  }
  isBot(i: number) {
    return this.cfg.players[i]?.kind === 'bot' || this.away.includes(i);
  }
  /** True for a shared-device match, where control passes between people. */
  get local() {
    return !this.cfg.live && this.cfg.players.filter((p) => p.kind === 'human').length > 1;
  }
  /** Two people on two phones, both acting at once. */
  get live() {
    return !!this.cfg.live;
  }
  /** From this step on the computer plays for this person. */
  leave(i: number) {
    if (this.done || this.isBot(i)) return;
    this.away.push(i);
    this.onLeave(i);
    const h = this.handoff;
    if (h?.to === i) {
      this.handoff = null;
      this.onReady(h);
    }
  }
  look(): Hud {
    const h = this.hud,
      me = this.viewer;
    if (!this.cfg.online) return h;
    if (this.live) return { ...h, turn: me, ...this.seats[me] };
    if (h.turn === me || this.done) return h;
    // somebody else's turn: no buttons, and nothing they are meant to keep secret
    return { ...h, watching: h.turn, enabled: false, scheme: 'none', caption: null, choices: null, meters: [], time: null };
  }
  /** One person's controls and instruction in a live match. */
  /** More than two people on two sides. */
  get big() {
    return this.cfg.players.length > 2;
  }
  /** Which side somebody is on. */
  sideOf(i: number): 0 | 1 {
    return (this.big ? (this.cfg.players[i]?.team ?? i % 2) : i) as 0 | 1;
  }
  protected members(side: number) {
    return this.cfg.players.map((_, i) => i).filter((i) => this.sideOf(i) === side);
  }
  protected seat(i: number, scheme: Scheme, caption: CopyKey | null, more: Partial<Hud> = {}, p?: Params) {
    const on = scheme !== 'none';
    this.seats[i] = { ...this.seats[i], scheme, enabled: on, caption: caption ? { k: caption, p } : null, ...more };
  }
  protected tell(i: number, k: CopyKey, tone: Tone, p?: Params) {
    this.seats[i] = { ...this.seats[i], toast: { k, p, tone, id: ++this.tid } };
  }
  /** Everything that decides what happens next, as plain data. */
  save(): unknown {
    const { cfg, viewer, ...rest } = this as Record<string, unknown>;
    void cfg;
    void viewer;
    return copy(rest);
  }
  load(saved: unknown) {
    Object.assign(this, copy(saved));
  }
  protected emit(type: string, d: Omit<GameEvent, 'id' | 'tick' | 'type'> = {}) {
    this.events.push({ id: ++this.eid, tick: this.tick, type, ...d });
  }
  /** A scoring key can pay out once per match. */
  protected award(key: string, player: number, pts: number) {
    if (this.scored.has(key)) return false;
    this.scored.add(key);
    if (!pts) return true;
    this.hud.scores = this.hud.scores.map((s, i) => (i === player ? s + pts : s));
    this.emit('score', { p: player, v: pts });
    return true;
  }
  protected say(k: CopyKey | null, p?: Params) {
    const c = this.hud.caption;
    if (!k) this.hud.caption = null;
    else if (!c || c.k !== k || p) this.hud.caption = { k, p };
  }
  protected toast(k: CopyKey, tone: Tone, p?: Params) {
    this.hud.toast = { k, p, tone, id: ++this.tid } satisfies Msg & { id: number; tone: Tone };
  }
  protected pass(to: number, note: CopyKey, secret: boolean) {
    if (!this.local || this.isBot(to)) return false;
    this.handoff = { to, note, secret };
    this.hud.enabled = false;
    this.emit('handoff', { p: to });
    return true;
  }
  input(player: number, cmd: Cmd) {
    if (this.done) return;
    if (this.handoff) {
      if (cmd.t === 'ready' && player === this.handoff.to) {
        const h = this.handoff;
        this.handoff = null;
        this.hud.toast = null;
        this.onReady(h);
      }
      return;
    }
    this.onInput(player, cmd);
  }
  /** Events raised by a press since the last step leave together with this step's own. */
  fixedStep() {
    if (!this.done && !this.handoff) {
      this.tick++;
      this.step();
    }
    const out = this.events;
    this.events = [];
    return out;
  }
  outcome() {
    return this.result;
  }
  /** `side`: the team that won, or -1 when the teams are level. */
  protected finish(o: Omit<Outcome, 'winners' | 'tie'> & { rank?: (a: number, b: number) => number; side?: number }) {
    const idx = o.scores.map((_, i) => i),
      cmp = o.rank ?? ((a: number, b: number) => o.scores[b] - o.scores[a]);
    const best = [...idx].sort(cmp)[0],
      winners =
        o.side === undefined
          ? idx.filter((i) => cmp(best, i) === 0)
          : idx.filter((i) => o.side! < 0 || this.cfg.players[i].team === o.side);
    this.result = {
      scores: o.scores,
      stats: o.stats,
      statKey: o.statKey,
      tip: o.tip,
      unit: o.unit,
      record: o.record,
      winners,
      tie: o.side === undefined ? winners.length > 1 : o.side < 0,
      side: o.side,
    };
    this.done = true;
    this.hud.scheme = 'none';
    this.hud.enabled = false;
    this.seats = this.seats.map((s) => ({ ...s, scheme: 'none', enabled: false, caption: null }));
    this.emit('matchEnd', { p: best });
  }
  reset() {
    this.tick = 0;
    this.hud = freshHud(this.cfg.players.length);
    this.handoff = null;
    this.done = false;
    this.events = [];
    this.scored.clear();
    this.result = null;
    this.seats = [];
    this.away = [];
    this.init();
  }
  dispose() {
    this.events = [];
  }
  abstract snapshot(): S;
  protected abstract init(): void;
  protected abstract step(): void;
  protected abstract onInput(player: number, cmd: Cmd): void;
  protected onReady(h: Handoff) {
    void h;
  }
  protected onLeave(i: number) {
    void i;
  }
}
