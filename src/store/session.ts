import { create } from 'zustand';
import { audio } from '@/audio/engine';
import { MODES, lesson } from '@/games/registry';
import {
  AVATARS,
  type AvatarId,
  type Cmd,
  type GameEvent,
  type GameModeId,
  type Handoff,
  type Hud,
  MODE_IDS,
  type MatchConfig,
  type Outcome,
  type Player,
  type RoundResult,
  type Sim,
  type VariantId,
} from '@/games/core/types';
import type { Director } from '@/scene/director';
import { earnCoins, type Gain, readWear, type Why } from '@/shop/goods';
import { useShop, wearing } from './shop';
import { type BadgeId, bestKey, usePrefs } from './prefs';

export type Status = 'idle' | 'loading' | 'countdown' | 'active' | 'paused' | 'handoff' | 'result' | 'error';
export type Overlay =
  | null
  | { kind: 'rules'; mode: GameModeId; variant: VariantId }
  | { kind: 'teach'; mode: GameModeId; variant: VariantId; then(): void }
  | { kind: 'settings' }
  | { kind: 'badges' }
  | { kind: 'setup'; mode: GameModeId; local: boolean; online?: boolean }
  | { kind: 'games'; mode: GameModeId }
  | { kind: 'friend' }
  | { kind: 'map' }
  | { kind: 'shop' }
  | { kind: 'room'; code?: string }
  | { kind: 'confirm'; what: 'exit' | 'restart' };
/** What an online match needs from the room. */
export interface Seat {
  me: number;
  loaded(): void;
  again(): void;
  leave(): void;
  /** tell the room which team won, -1 for a draw */ over(team: number): void;
  frame(): void;
}
export interface SetupChoice {
  mode: GameModeId;
  variant: VariantId;
  players: Player[];
  practice: boolean;
}
interface SessionState {
  screen: 'hub' | 'match';
  selected: GameModeId;
  variant: VariantId;
  status: Status;
  count: number;
  hud: Hud | null;
  cfg: MatchConfig | null;
  handoff: Handoff | null;
  outcome: Outcome | null;
  rounds: RoundResult[];
  newBest: boolean[];
  earned: BadgeId[];
  /** coins from this match */ gains: Gain[];
  overlay: Overlay;
  hiddenPause: boolean;
  stage: 'boot' | 'ready' | 'error' | 'nowebgl' | 'lost';
  input: 'key' | 'mouse' | 'touch';
  previewing: GameModeId | null;
  /** the game circle you are standing in */ near: GameModeId | null;
  /** the opening menu is up */ menu: boolean;
  /** the game the map point leads to */ guide: GameModeId | null;
  /** which player this phone is, in an online match */ me: number | null;
  /** who everyone is waiting for */ waiting: number | null;
  /** who wants to play again */ again: number[];
}
export const useSession = create<SessionState>()(() => ({
  screen: 'hub',
  selected: 'chol-chhoung',
  variant: 'classic',
  status: 'idle',
  count: 0,
  hud: null,
  cfg: null,
  handoff: null,
  outcome: null,
  rounds: [],
  newBest: [],
  earned: [],
  gains: [],
  overlay: null,
  hiddenPause: false,
  stage: 'boot',
  input: 'mouse',
  previewing: null,
  near: null,
  menu: true,
  guide: null,
  me: null,
  waiting: null,
  again: [],
}));
const get = useSession.getState,
  set = useSession.setState;
let director: Director | null = null,
  countT = 0,
  tick = 0,
  roundStart = 0,
  opening = 0,
  seat: Seat | null = null,
  fromMenu = false;
const COUNT = 0.62;
/** the documented form comes first in every list, so it is the default */
const first = (m: GameModeId) => MODES[m].variants[0];
export const getDirector = () => director;
const makeSeed = () => (typeof crypto !== 'undefined' ? crypto.getRandomValues(new Uint32Array(1))[0] : Date.now()) % 1_000_000;
const human = (s: Sim, i?: number) => i !== undefined && (s.cfg.online ? i === s.viewer : s.cfg.players[i]?.kind === 'human');

/** Badges come from things that really happened in the simulation, and only to people. */
function badgesFor(ev: GameEvent[], s: Sim): BadgeId[] {
  const out: BadgeId[] = [],
    m = s.cfg.mode;
  for (const e of ev) {
    const me = human(s, e.p);
    if (m === 'chol-chhoung' && e.type === 'catch' && e.flag && me) out.push('firstCatch');
    if (m === 'bos-angkunh' && e.type === 'clear' && me) out.push('clearRow');
    if (m === 'teanh-proat' && e.type === 'win' && human(s, s.hud.turn) && (s.snapshot() as { marker: number }).marker >= 1.499)
      out.push('fullPull');
    if (e.type === 'reclaim' && me) out.push('unseen');
    if (e.type === 'safe' && me) out.push('guardian');
    if (m === 'sdaech-chong' && s.cfg.variant !== 'challenges' && e.type === 'match' && me) out.push('mindReader');
    if (e.type === 'mult' && e.v === 4 && human(s, s.hud.turn)) out.push('onBeat');
    if (m === 'lort-antaek' && e.type === 'finish' && me && s.hud.hearts === 3) out.push('lightFeet');
  }
  return out;
}
function earn(list: BadgeId[]) {
  const p = usePrefs.getState(),
    fresh = [...new Set(list)].filter((b) => !p.badges.includes(b));
  if (!fresh.length) return;
  p.set({ badges: [...p.badges, ...fresh] });
  set({ earned: [...get().earned, ...fresh] });
  for (const b of fresh) pay('badge', b);
}
/** Coins go straight into the purse on this device. */
function pay(why: Why, key?: string) {
  const { purse, gain } = earnCoins(usePrefs.getState().purse, why, key);
  if (!gain) return;
  usePrefs.getState().set({ purse });
  set({ gains: [...get().gains, gain] });
}
function settle(s: Sim) {
  const o = s.outcome();
  // online, a late press from the other phone could still change the ending
  if (!o || get().status === 'result' || (director?.match?.net && !director.match.net.final)) return;
  const c = s.cfg,
    p = usePrefs.getState(),
    best = { ...p.best },
    k = bestKey(c.mode, c.variant, c.difficulty, c.assist),
    newBest = c.players.map((_, i) => {
      if (!human(s, i) || (c.variant === 'challenges' && c.players.filter((x) => x.kind === 'human').length > 1)) return false;
      const v = o.record[i] ?? 0;
      if (v > (best[k] ?? 0)) {
        best[k] = v;
        return true;
      }
      return false;
    });
  const done = p.done.includes(c.mode) ? p.done : [...p.done, c.mode];
  p.set({ best, done });
  const more: BadgeId[] = [];
  if (c.players.filter((x) => x.kind === 'human').length > 1) more.push('goodHost');
  if (done.length === MODE_IDS.length) more.push('allEight');
  earn(more);
  if (!c.practice) {
    pay('play');
    if (!o.tie && o.winners.some((i) => human(s, i))) pay('win');
    pay('first', c.mode);
    if (newBest.some(Boolean)) pay('best');
    if (c.players.filter((x) => x.kind === 'human').length > 1) pay('friend');
  }
  if (director?.match?.net) seat?.over(o.tie ? -1 : c.players[o.winners[0]].team);
  set({ status: 'result', outcome: o, newBest, hud: { ...s.look() }, waiting: null, overlay: null, handoff: null });
  if (p.sound) audio.chime(o.winners.some((i) => human(s, i)));
}
export const directorHooks = {
  running: () => get().status === 'active' && get().overlay === null,
  latency: () => usePrefs.getState().offsetMs / 1000,
  onEvents(ev: GameEvent[], s: Sim) {
    earn(badgesFor(ev, s));
    for (const e of ev)
      if (e.type === 'roundEnd') {
        const c = s.cfg,
          sc = [...s.hud.scores],
          top = Math.max(...sc),
          w = sc.map((v, i) => (v === top ? c.players[i].id : '')).filter(Boolean);
        set({
          rounds: [
            ...get().rounds,
            {
              matchId: c.matchId,
              roundId: e.i ?? 0,
              modeId: c.mode,
              scores: sc,
              winnerIds: w,
              tie: w.length > 1,
              stats: {},
              seed: c.seed,
              duration: (s.tick - roundStart) / 60,
            },
          ],
        });
        roundStart = s.tick;
      }
    set({ hud: { ...s.look() } });
    if (s.handoff && get().status === 'active' && (!s.cfg.online || s.handoff.to === s.viewer)) {
      // with many friends waiting, a turn simply begins
      if (s.cfg.online && s.cfg.players.length > 2 && !s.handoff.secret) {
        director?.command({ t: 'ready' });
        audio.chime(true);
      } else {
        director?.release();
        set({ status: 'handoff', handoff: s.handoff });
      }
    }
    if (s.done) settle(s);
  },
  near(m: GameModeId | null) {
    if (get().near !== m) set(m ? { near: m, selected: m, variant: first(m) } : { near: null });
    // you have arrived
    if (m && m === get().guide) session.guide(null);
  },
  shop() {
    session.overlay({ kind: 'shop' });
  },
  moved() {
    if (!usePrefs.getState().walked) usePrefs.getState().set({ walked: true });
  },
  onFrame() {
    const m = director?.match;
    if (!m) return;
    const st = get();
    if (m.net) {
      seat?.frame();
      const w = st.status === 'result' ? null : m.net.waiting;
      if (w !== st.waiting) set({ waiting: w });
    }
    if (st.status === 'active' && ++tick % 4 === 0) set({ hud: { ...m.sim.look() } });
  },
  countdown(dt: number) {
    if (get().status !== 'countdown' || get().overlay) return;
    countT -= dt;
    const c = Math.max(0, Math.ceil(countT / COUNT));
    if (c !== get().count) {
      set({ count: c });
      if (c > 0) audio.tick();
    }
    if (countT <= 0) {
      set({ status: 'active' });
      audio.drum({ v: 0.6 });
    }
  },
};
const countIn = () => {
  countT = COUNT * 3;
  audio.flush();
  set({ status: 'countdown', count: 3, handoff: null });
  audio.tick();
};

export const session = {
  attach(d: Director | null) {
    director = d;
    d?.village.title(get().menu);
    session.dress();
  },
  async preview(mode: GameModeId, variant: VariantId = first(mode)) {
    const d = director;
    if (!d?.ready) return;
    try {
      if (await d.openDemo(mode, variant)) set({ previewing: mode });
    } catch {
      set({ stage: 'error' });
    }
  },
  select(mode: GameModeId) {
    set({ selected: mode, variant: first(mode) });
  },
  /** Become one of the friends. The village keeps running while the model arrives. */
  async become(avatar: AvatarId) {
    const p = usePrefs.getState(),
      seats = [...p.seats],
      clash = seats.findIndex((s, i) => i > 0 && s.avatar === avatar);
    if (clash > 0) seats[clash] = { ...seats[clash], avatar: seats[0].avatar };
    seats[0] = { ...seats[0], avatar };
    p.set({ seats, met: true });
    try {
      await director?.walkAs(avatar);
    } catch {
      set({ stage: 'error' });
    }
  },
  /** Put on what was chosen in the shop, or what is being tried on. */
  dress() {
    director?.village.wear(wearing());
  },
  /** The opening menu, over the dancing village. */
  menu(on: boolean) {
    if (get().menu !== on) set({ menu: on });
    director?.village.title(on);
  },
  /** Put a map point on a game: arrows on the ground and a picture over it lead the way. */
  guide(mode: GameModeId | null) {
    if (mode) session.menu(false);
    const at = mode && get().near === mode;
    set(mode ? { overlay: null, selected: mode, guide: at ? null : mode } : { guide: null });
    director?.village.guide(at ? null : mode);
  },
  /** Be brought close to a game at once, and walk the last steps. */
  goTo(mode: GameModeId) {
    session.menu(false);
    session.guide(null);
    set({ overlay: null, selected: mode });
    director?.village.goTo(mode);
  },
  async start(c: SetupChoice) {
    audio.unlock();
    const p = usePrefs.getState();
    const cfg: MatchConfig = {
      matchId: `m${Date.now().toString(36)}`,
      mode: c.mode,
      variant: c.variant,
      players: c.players.map((x, i) => ({ ...x, ready: true, wear: i ? [] : readWear(p.purse.wear) })),
      difficulty: p.difficulty,
      assist: p.assist,
      practice: c.practice && MODES[c.mode].hasPractice && c.variant === 'main',
      seed: makeSeed(),
    };
    await session.open(cfg);
  },
  /** The first time, someone explains the game before it begins. `again`: it was asked for, so explain it anyway. */
  teach(mode: GameModeId, variant: VariantId, then: () => void, again = false) {
    audio.unlock();
    const key = lesson(mode, variant);
    if (!again && usePrefs.getState().taught.includes(key)) return then();
    session.overlay({
      kind: 'teach',
      mode,
      variant,
      then() {
        const p = usePrefs.getState();
        if (!p.taught.includes(key)) p.set({ taught: [...p.taught, key] });
        session.overlay(null);
        then();
      },
    });
  },
  async open(cfg: MatchConfig, at: Seat | null = null) {
    const n = ++opening;
    session.menu(false);
    seat = at;
    set({
      screen: 'match',
      selected: cfg.mode,
      variant: cfg.variant,
      status: 'loading',
      overlay: null,
      cfg,
      outcome: null,
      rounds: [],
      newBest: [],
      earned: [],
      gains: [],
      hud: null,
      handoff: null,
      hiddenPause: false,
      me: at?.me ?? null,
      waiting: null,
      again: [],
    });
    roundStart = 0;
    if (!director) return;
    try {
      const ok = await director.openMatch(cfg, at?.me);
      if (!ok || n !== opening) return;
      const s = director.match!.sim;
      set({ hud: { ...s.look() }, previewing: null });
      if (at) {
        // the match begins when every phone is ready
        at.loaded();
        return;
      }
      if (
        cfg.players.filter((x) => x.kind === 'human').length > 1 &&
        !(cfg.mode === 'sdaech-chong' && cfg.variant === 'challenges')
      )
        set({
          status: 'handoff',
          handoff: { to: 0, note: cfg.mode === 'sdaech-chong' ? 'sdaech.cue' : 'handoff.same', secret: false },
        });
      else countIn();
      if (cfg.practice) {
        const pr = usePrefs.getState();
        if (!pr.practiced.includes(cfg.mode)) pr.set({ practiced: [...pr.practiced, cfg.mode] });
      }
    } catch {
      if (n === opening) set({ status: 'error' });
    }
  },
  openOnline: (cfg: MatchConfig, at: Seat) => session.open(cfg, at),
  /** Every phone has the game loaded. */
  beginOnline() {
    if (seat && director?.match?.net) countIn();
  },
  /** The private curtain is lifted. Held inputs were already cleared. */
  acceptHandoff() {
    const h = get().handoff,
      s = director?.match?.sim;
    audio.unlock();
    if (!h || !s) return;
    if (director?.match?.net) director.command({ t: 'ready' });
    else if (s.handoff) s.input(h.to, { t: 'ready' });
    set({ hud: { ...s.look() } });
    countIn();
  },
  pause(hidden = false) {
    const st = get().status;
    if (st !== 'active' && st !== 'countdown') return;
    director?.release();
    audio.flush();
    set({ status: 'paused', hiddenPause: hidden });
  },
  resume() {
    if (get().status !== 'paused') return;
    audio.unlock();
    set({ hiddenPause: false, overlay: null });
    countIn();
  },
  restart() {
    const c = get().cfg;
    if (seat && c) {
      if (get().status === 'error') void session.open(c, seat);
      else seat.again();
      return;
    }
    if (c) void session.open({ ...c, matchId: `m${Date.now().toString(36)}`, seed: makeSeed(), practice: false });
  },
  next() {
    const c = get().cfg;
    if (!c) return;
    const i = MODE_IDS.indexOf(c.mode),
      mode = MODE_IDS[(i + 1) % MODE_IDS.length];
    const players = c.players.slice(0, 2);
    void session.open({
      ...c,
      mode,
      variant: first(mode),
      players,
      matchId: `m${Date.now().toString(36)}`,
      seed: makeSeed(),
      practice: false,
    });
  },
  exit() {
    opening++;
    const left = seat;
    seat = null;
    left?.leave();
    const d = director,
      mode = get().selected;
    d?.closeMatch();
    set({ near: null, previewing: null });
    if (d) {
      d.village.standAt(mode);
      void d
        .walkAs(usePrefs.getState().seats[0].avatar)
        .then(() => d.village.relabel(usePrefs.getState().locale, usePrefs.getState().done));
    }
    set({
      screen: 'hub',
      status: 'idle',
      cfg: null,
      outcome: null,
      hud: null,
      handoff: null,
      overlay: null,
      variant: first(mode),
      me: null,
      waiting: null,
      again: [],
    });
  },
  overlay(o: Overlay) {
    const s = get();
    if (o && s.screen === 'match') session.pause();
    set({ overlay: o });
    if (o?.kind === 'shop' || s.overlay?.kind === 'shop') {
      if (o?.kind === 'shop') {
        fromMenu = s.menu;
        session.menu(false);
      }
      useShop.setState({ trying: null, back: false });
      director?.village.fit(o?.kind === 'shop');
      session.dress();
      // back to where the shop was opened
      if (!o && fromMenu) session.menu(true);
    }
    if (o?.kind === 'rules') void session.preview(o.mode, o.variant);
    else if (o?.kind === 'teach') void session.preview(o.mode, o.variant);
    else if (s.overlay?.kind === 'rules' || s.overlay?.kind === 'teach') {
      director?.closeDemo();
      set({ previewing: null });
    }
  },
  skipPractice() {
    const c = get().cfg;
    if (c) void session.open({ ...c, practice: false, matchId: `m${Date.now().toString(36)}` });
  },
  send(cmd: Cmd, at?: number) {
    director?.command(cmd, at);
  },
};
export const defaultPlayers = (local: boolean, n: number, names: (i: number) => string): Player[] => {
  const seats = usePrefs.getState().seats,
    used = new Set<string>();
  return Array.from({ length: n }, (_, i) => {
    let a = seats[i]?.avatar ?? AVATARS[i];
    if (used.has(a)) a = AVATARS.find((x) => !used.has(x))!;
    used.add(a);
    const kind = local || i === 0 ? 'human' : 'bot';
    return { id: `p${i + 1}`, displayName: seats[i]?.name || names(i), avatar: a, team: (i % 2) as 0 | 1, kind, ready: false };
  });
};
