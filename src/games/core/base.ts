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
  constructor(readonly cfg: MatchConfig) {
    this.hud = freshHud(cfg.players.length);
  }
  protected get t() {
    return this.tick / 60;
  }
  isBot(i: number) {
    return this.cfg.players[i]?.kind === 'bot';
  }
  /** True for a shared-device match, where control passes between people. */
  get local() {
    return !this.cfg.live && this.cfg.players.filter((p) => p.kind === 'human').length > 1;
  }
  /** Two people on two phones, both acting at once. */
  get live() {
    return !!this.cfg.live;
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
  protected finish(o: Omit<Outcome, 'winners' | 'tie'> & { rank?: (a: number, b: number) => number }) {
    const idx = o.scores.map((_, i) => i),
      cmp = o.rank ?? ((a: number, b: number) => o.scores[b] - o.scores[a]);
    const best = [...idx].sort(cmp)[0],
      winners = idx.filter((i) => cmp(best, i) === 0);
    this.result = {
      scores: o.scores,
      stats: o.stats,
      statKey: o.statKey,
      tip: o.tip,
      unit: o.unit,
      record: o.record,
      winners,
      tie: winners.length > 1,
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
}
