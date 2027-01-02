import { EDGE } from '@/village/edge';
import { SLOTS } from '@/village/romvong';
import {
  AVATARS,
  type AvatarId,
  type Cmd,
  type Difficulty,
  type GameModeId,
  isGirl,
  type MatchConfig,
  MODE_IDS,
  type VariantId,
} from '@/games/core/types';
import { isGood, readWear, type Wear } from '@/shop/goods';
import { isCrowd, isLive, MODES } from '@/games/registry';
import type { Packet } from './loop';

/**
 * A room is one person's phone that everybody else connects to. That phone keeps the list of who is here,
 * who is asking whom to play, and which games are on. The others send wishes and receive the list.
 * Nothing in here knows how the phones are connected, so tests can use pretend wires.
 */
export const PROTOCOL = 4;
export const MAX_PEOPLE = 20;
/**
 * Seconds. gone: how long two people wait for a lost phone. crowd: how long many people do, before the computer takes
 * over. again: how long the keen ones wait for the rest before a crowd starts the next match.
 */
export const LIMITS = { quiet: 7, gone: 45, crowd: 9, idle: 120, again: 15 } as const;

export interface Member {
  id: number;
  name: string;
  avatar: AvatarId;
  /** things from the shop */ wear: Wear;
  /** heard from lately */ on: boolean;
}
export interface Invite {
  id: number;
  from: number;
  mode: GameModeId;
  variant: VariantId;
  difficulty: Difficulty;
  assist: boolean;
  /** everyone who said yes, beginning with whoever asked */ yes: number[];
  no: number[];
}
export interface Game {
  id: number;
  cfg: MatchConfig;
  /** member behind each seat, -1 for the computer */ seats: number[];
  loaded: number[];
  again: number[];
  /** pairs that play side by side and count together */ group?: number;
}
/** Two teams that met in pairs. */
export interface Group {
  id: number;
  /** pairs won by each team */ won: [number, number];
  /** pairs still playing */ open: number;
}
export interface RoomState {
  members: Member[];
  invites: Invite[];
  games: Game[];
  groups: Group[];
}
/** x, y, z, direction, speed. A speed below zero is a place in the circle dance: -1 is the first. */
export type Place = [number, number, number, number, number];
export interface GamePacket {
  g: number;
  p: number;
  k: Packet;
  /** how many presses of each seat have arrived here */ a: number[];
  /** sender's clock, for measuring the delay */ s: number;
  /** the last clock received from each seat, and how long ago */ e: ([number, number] | null)[];
}
/** The same, with only the parts that concern the phone it is passed on to. */
export type Passed = Omit<GamePacket, 'g' | 'a' | 'e'> & { a: number; e: [number, number] | null };
export type Wish =
  | { t: 'me'; name: string; avatar: AvatarId; wear: Wear }
  | { t: 'ask'; mode: GameModeId; variant: VariantId; difficulty: Difficulty; assist: boolean }
  | { t: 'yes' | 'no' | 'start' | 'cancel'; i: number }
  | { t: 'loaded' | 'again' | 'out'; g: number }
  /** the match is over; w is the winning team, or -1 */
  | { t: 'won'; g: number; w: number }
  | { t: 'at'; p: Place }
  | { t: 'g'; m: GamePacket }
  | { t: 'hb' }
  | { t: 'bye' };
type Hello = {
  t: 'hi';
  v: number;
  key: string;
  name: string;
  avatar: AvatarId;
  wear: Wear;
  /** the match this phone is still in, if any */ g?: number;
};
export type Refusal = 'version' | 'full';
export type News =
  | { t: 'welcome'; me: number }
  | { t: 'refused'; why: Refusal }
  | { t: 'state'; s: RoomState }
  | { t: 'ats'; a: [number, Place][] }
  | { t: 'gs'; g: number; l: Passed[] }
  /** somebody left a big match, which goes on. k is everything they said */
  | { t: 'gone'; g: number; p: number; by: number; k: Packet }
  | { t: 'out'; g: number; by: number; why: 'left' | 'lost' }
  | { t: 'hb' }
  | { t: 'bye' };
export interface Pipe {
  send(m: unknown): void;
  close(): void;
}

/* ---- everything that arrives from another phone is checked before it is used ---- */
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v),
  num = (v: unknown, lo = -1e9, hi = 1e9): v is number => typeof v === 'number' && v >= lo && v <= hi,
  int = (v: unknown, lo = 0, hi = 1e9): v is number => num(v, lo, hi) && Number.isInteger(v),
  one = <T extends string>(v: unknown, l: readonly T[]): v is T => l.includes(v as T);
const okWear = (v: unknown): v is Wear => Array.isArray(v) && v.length <= 4 && v.every(isGood);
export const cleanName = (v: unknown) =>
  typeof v === 'string'
    ? [...v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim()].slice(0, 16).join('')
    : '';
function okCmd(c: unknown): c is Cmd {
  if (!isObj(c)) return false;
  switch (c.t) {
    case 'down':
    case 'up':
      return one(c.k, ['left', 'right', 'up', 'down', 'act', 'alt']) && (c.ago === undefined || num(c.ago, -1, 2));
    case 'axis':
      return num(c.x, -2, 2) && num(c.y, -2, 2);
    case 'drag':
      return one(c.phase, ['move', 'end', 'cancel']) && num(c.x, -1e3, 1e3) && num(c.y, -1e3, 1e3);
    case 'set':
      return typeof c.name === 'string' && c.name.length < 16 && num(c.v, -1e3, 1e3);
    case 'choose':
      return int(c.i, 0, 99);
    case 'ready':
      return true;
    default:
      return false;
  }
}
function okPacket(k: unknown): k is Packet {
  return (
    isObj(k) &&
    int(k.n) &&
    int(k.head) &&
    Array.isArray(k.c) &&
    k.c.length <= 400 &&
    k.c.every((x) => Array.isArray(x) && x.length === 2 && int(x[0]) && okCmd(x[1])) &&
    (k.h === undefined || (Array.isArray(k.h) && int(k.h[0]) && int(k.h[1], 0, 2 ** 32)))
  );
}
export function okGame(m: unknown): m is GamePacket {
  return (
    isObj(m) &&
    int(m.g) &&
    int(m.p, 0, MAX_PEOPLE - 1) &&
    num(m.s, 0, 1e15) &&
    Array.isArray(m.a) &&
    m.a.length <= MAX_PEOPLE &&
    m.a.every((x) => int(x)) &&
    Array.isArray(m.e) &&
    m.e.length <= MAX_PEOPLE &&
    m.e.every(okEcho) &&
    okPacket(m.k)
  );
}
const okEcho = (x: unknown) => x === null || (Array.isArray(x) && num(x[0], 0, 1e15) && num(x[1], 0, 1e15));
const okPassed = (m: unknown): m is Passed =>
  isObj(m) && int(m.p, 0, MAX_PEOPLE - 1) && num(m.s, 0, 1e15) && int(m.a) && okEcho(m.e) && okPacket(m.k);
const okPlace = (p: unknown): p is Place =>
  Array.isArray(p) &&
  p.length === 5 &&
  num(p[0], EDGE.x0 - 1, EDGE.x1 + 1) &&
  num(p[1], -2, 8) &&
  num(p[2], EDGE.z0 - 1, EDGE.z1 + 1) &&
  num(p[3], -99, 99) &&
  num(p[4], -SLOTS, 20);
function okWish(m: unknown): m is Wish {
  if (!isObj(m)) return false;
  switch (m.t) {
    case 'me':
      return typeof m.name === 'string' && one(m.avatar, AVATARS) && okWear(m.wear);
    case 'ask':
      return (
        one(m.mode, MODE_IDS) &&
        one(m.variant, MODES[m.mode].variants) &&
        one(m.difficulty, ['easy', 'normal', 'hard']) &&
        typeof m.assist === 'boolean'
      );
    case 'yes':
    case 'no':
    case 'start':
    case 'cancel':
      return int(m.i);
    case 'loaded':
    case 'again':
    case 'out':
      return int(m.g);
    case 'won':
      return int(m.g) && int(m.w, -1, 1);
    case 'at':
      return okPlace(m.p);
    case 'g':
      return okGame(m.m);
    case 'hb':
    case 'bye':
      return true;
    default:
      return false;
  }
}
const ints = (v: unknown) => Array.isArray(v) && v.length <= MAX_PEOPLE && v.every((x) => int(x, -1));
function okCfg(c: unknown): c is MatchConfig {
  return (
    isObj(c) &&
    typeof c.matchId === 'string' &&
    one(c.mode, MODE_IDS) &&
    one(c.variant, MODES[c.mode].variants) &&
    one(c.difficulty, ['easy', 'normal', 'hard']) &&
    typeof c.assist === 'boolean' &&
    c.practice === false &&
    int(c.seed) &&
    c.online === true &&
    typeof c.live === 'boolean' &&
    Array.isArray(c.players) &&
    c.players.length >= 2 &&
    c.players.length <= (isCrowd(c.mode, c.variant) ? MAX_PEOPLE : 2) &&
    c.players.every(
      (p) =>
        isObj(p) &&
        one(p.kind, ['human', 'bot']) &&
        (p.team === 0 || p.team === 1) &&
        typeof p.displayName === 'string' &&
        one(p.avatar, AVATARS) &&
        okWear(p.wear),
    )
  );
}
export function okNews(m: unknown): m is News {
  if (!isObj(m)) return false;
  switch (m.t) {
    case 'welcome':
      return int(m.me);
    case 'refused':
      return one(m.why, ['version', 'full']);
    case 'state': {
      const s = m.s;
      return (
        isObj(s) &&
        Array.isArray(s.members) &&
        s.members.length <= MAX_PEOPLE &&
        s.members.every((x) => isObj(x) && int(x.id) && typeof x.name === 'string' && one(x.avatar, AVATARS) && okWear(x.wear)) &&
        Array.isArray(s.invites) &&
        s.invites.every(
          (x) =>
            isObj(x) &&
            int(x.id) &&
            int(x.from) &&
            one(x.mode, MODE_IDS) &&
            one(x.variant, MODES[x.mode].variants) &&
            ints(x.yes) &&
            ints(x.no),
        ) &&
        Array.isArray(s.games) &&
        s.games.every((x) => isObj(x) && int(x.id) && okCfg(x.cfg) && ints(x.seats) && ints(x.loaded) && ints(x.again)) &&
        Array.isArray(s.groups) &&
        s.groups.every((x) => isObj(x) && int(x.id) && int(x.open) && Array.isArray(x.won) && x.won.length === 2 && ints(x.won))
      );
    }
    case 'ats':
      return Array.isArray(m.a) && m.a.length <= MAX_PEOPLE && m.a.every((x) => Array.isArray(x) && int(x[0]) && okPlace(x[1]));
    case 'gs':
      return int(m.g) && Array.isArray(m.l) && m.l.length <= 400 && m.l.every(okPassed);
    case 'gone':
      return int(m.g) && int(m.p, 0, MAX_PEOPLE - 1) && int(m.by) && okPacket(m.k);
    case 'out':
      return int(m.g) && int(m.by);
    case 'hb':
    case 'bye':
      return true;
    default:
      return false;
  }
}

interface Guest {
  id: number;
  key: string;
  pipe: Pipe | null;
  heard: number;
}
/** What one person has pressed in a match so far, kept by the room for the day they leave. */
type Diary = { n: number; head: number; c: Packet['c'] };
const LAST = 400;
/**
 * Two teams, girls against boys, as even as they can be. Two people are simply one against one, in the order they came.
 */
export function teams(who: { id: number; avatar: AvatarId }[]): { id: number; team: 0 | 1 }[] {
  if (who.length === 2) return who.map((m, i) => ({ id: m.id, team: i as 0 | 1 }));
  const t = [who.filter((m) => isGirl(m.avatar)), who.filter((m) => !isGirl(m.avatar))];
  while (Math.abs(t[0].length - t[1].length) > 1) {
    const k = t[0].length > t[1].length ? 0 : 1;
    t[1 - k].push(t[k].pop()!);
  }
  const first = t[0].includes(who[0]) ? 0 : 1,
    out: { id: number; team: 0 | 1 }[] = [];
  for (let i = 0; out.length < who.length; i++)
    for (const k of [first, 1 - first] as (0 | 1)[]) if (t[k][i]) out.push({ id: t[k][i].id, team: k });
  return out;
}

/** The phone that made the room. It takes part like everybody else, as member 0. */
export class Host {
  readonly me = 0;
  readonly state: RoomState = { members: [], invites: [], games: [], groups: [] };
  private guests: Guest[] = [];
  private places = new Map<number, Place>();
  /** who moved since the last beat; everybody when somebody new came */ private moved = new Set<number>();
  private diaries = new Map<number, Diary[]>();
  /** big matches: packets wait here a moment, so that each phone gets them together */
  private out = new Map<number, { g: number; l: Passed[] }>();
  private keen = new Map<number, number>();
  private dirty = true;
  private nextId = 1;
  private nextThing = 1;
  private now = 0;
  constructor(
    self: { name: string; avatar: AvatarId; wear?: Wear },
    private tell: (n: News) => void,
    private seed: () => number,
  ) {
    this.state.members.push({ id: 0, name: cleanName(self.name), avatar: self.avatar, wear: readWear(self.wear), on: true });
  }
  /** A new wire. Returns what to call when something arrives on it, and when it closes. */
  connect(pipe: Pipe): { receive(m: unknown): void; closed(): void } {
    let g: Guest | null = null;
    return {
      receive: (m) => {
        if (!g) {
          g = this.hello(m, pipe);
          return;
        }
        if (g.pipe !== pipe) return;
        g.heard = this.now;
        this.awake(g.id, true);
        if (okWish(m)) this.act(m, g.id);
      },
      closed: () => {
        if (g?.pipe !== pipe) return;
        g.pipe = null;
        this.awake(g.id, false);
      },
    };
  }
  private hello(m: unknown, pipe: Pipe): Guest | null {
    if (!isObj(m) || m.t !== 'hi' || typeof m.key !== 'string' || m.key.length < 8 || !one(m.avatar, AVATARS)) return null;
    const h = m as Hello,
      refuse = (why: Refusal) => {
        pipe.send({ t: 'refused', why } satisfies News);
        return null;
      };
    if (h.v !== PROTOCOL) return refuse('version');
    let g = this.guests.find((x) => x.key === h.key);
    if (g) {
      // the same phone again, after losing its connection
      const old = g.pipe;
      g.pipe = pipe;
      if (old && old !== pipe) old.close();
    } else {
      if (this.state.members.length >= MAX_PEOPLE) return refuse('full');
      g = { id: this.nextId++, key: h.key, pipe, heard: this.now };
      this.guests.push(g);
      this.state.members.push({
        id: g.id,
        name: this.called(cleanName(h.name)),
        avatar: this.free(h.avatar),
        wear: [],
        on: true,
      });
    }
    this.member(g.id)!.wear = readWear(h.wear);
    // the page was loaded again: it cannot go back into a running match
    for (const x of this.state.games.filter((x) => x.seats.includes(g!.id) && x.id !== h.g)) this.end(x.id, g.id, 'lost');
    for (const id of this.places.keys()) this.moved.add(id);
    g.heard = this.now;
    this.awake(g.id, true);
    pipe.send({ t: 'welcome', me: g.id } satisfies News);
    this.dirty = true;
    return g;
  }
  /** Two friends called Dara become Dara and Dara 2. */
  private called(want: string, not = -1) {
    const used = new Set(this.state.members.filter((m) => m.id !== not).map((m) => m.name));
    let name = want;
    for (let i = 2; used.has(name); i++) name = `${[...want].slice(0, 13).join('')} ${i}`;
    return name;
  }
  /** Nobody looks like anybody else while there are faces left; after that, friends may be twins. */
  private free(want: AvatarId, not = -1): AvatarId {
    const used = new Set(this.state.members.filter((m) => m.id !== not).map((m) => m.avatar));
    return used.has(want) ? (AVATARS.find((a) => !used.has(a) && isGirl(a) === isGirl(want)) ?? want) : want;
  }
  private awake(id: number, on: boolean) {
    const m = this.member(id);
    if (!m || m.on === on) return;
    m.on = on;
    this.dirty = true;
  }
  private member(id: number) {
    return this.state.members.find((m) => m.id === id);
  }
  private playing(id: number) {
    return this.state.games.some((g) => g.seats.includes(id));
  }
  /** Someone's wish, already checked. */
  act(w: Wish, by = 0) {
    const s = this.state,
      me = this.member(by);
    if (!me) return;
    switch (w.t) {
      case 'at':
        this.places.set(by, w.p);
        this.moved.add(by);
        return;
      case 'hb':
        return;
      case 'g':
        this.pass(w.m, by);
        return;
      case 'bye':
        this.remove(by, 'left');
        return;
      case 'me': {
        me.name = this.called(cleanName(w.name), by);
        me.wear = readWear(w.wear);
        if (!this.playing(by)) me.avatar = this.free(w.avatar, by);
        break;
      }
      case 'ask': {
        if (this.playing(by)) return;
        this.withdraw(by);
        const { mode, variant, difficulty, assist } = w;
        s.invites.push({ id: this.nextThing++, from: by, mode, variant, difficulty, assist, yes: [by], no: [] });
        break;
      }
      case 'yes': {
        const i = s.invites.find((x) => x.id === w.i);
        if (!i || this.playing(by) || i.yes.includes(by)) return;
        // saying yes to someone also takes back what you asked yourself
        this.withdraw(by);
        i.no = i.no.filter((x) => x !== by);
        i.yes.push(by);
        this.ripe(i);
        break;
      }
      case 'no': {
        const i = s.invites.find((x) => x.id === w.i);
        if (!i || i.from === by) return;
        i.yes = i.yes.filter((x) => x !== by);
        if (!i.no.includes(by)) i.no.push(by);
        this.ripe(i);
        break;
      }
      case 'cancel':
        s.invites = s.invites.filter((x) => x.id !== w.i || x.from !== by);
        break;
      case 'start': {
        const i = s.invites.find((x) => x.id === w.i);
        if (i && i.from === by && i.yes.length >= 2) this.begin(i);
        break;
      }
      case 'loaded':
      case 'again': {
        const g = s.games.find((x) => x.id === w.g);
        if (!g?.seats.includes(by)) return;
        const list = w.t === 'loaded' ? g.loaded : g.again;
        if (list.includes(by)) return;
        list.push(by);
        if (w.t === 'again') {
          const k = g.group ?? -g.id;
          if (!this.keen.has(k)) this.keen.set(k, this.now);
          this.rematch(g);
        }
        break;
      }
      case 'won': {
        const g = s.games.find((x) => x.id === w.g),
          u = s.groups.find((x) => x.id === g?.group);
        // one report is enough; both phones of a pair always agree
        if (!g?.seats.includes(by) || !u || this.diaries.get(-g.id)) return;
        this.diaries.set(-g.id, []);
        u.open--;
        if (w.w >= 0) u.won[w.w]++;
        break;
      }
      case 'out':
        this.end(w.g, by, 'left');
        break;
    }
    this.dirty = true;
  }
  private withdraw(id: number) {
    this.state.invites = this.state.invites.filter((i) => i.from !== id);
    for (const i of this.state.invites) i.yes = i.yes.filter((x) => x !== id);
  }
  /** Everybody who could come has answered. */
  private ripe(i: Invite) {
    const open = this.state.members.some((m) => m.on && !this.playing(m.id) && !i.yes.includes(m.id) && !i.no.includes(m.id));
    if (!open && i.yes.length >= 2) this.begin(i);
  }
  private begin(i: Invite) {
    const who = i.yes.filter((x) => this.member(x) && !this.playing(x));
    if (who.length < 2 || who[0] !== i.from) return;
    who.forEach((x) => this.withdraw(x));
    this.launch(who, i);
  }
  /** Everybody into one match, or into pairs that play at the same time. */
  private launch(who: number[], o: Pick<MatchConfig, 'mode' | 'variant' | 'difficulty' | 'assist'>) {
    const list = teams(who.map((x) => this.member(x)!));
    if (isCrowd(o.mode, o.variant) || list.length === 2) return void this.open(list, o);
    const first = list[0].team,
      group: Group = { id: this.nextThing++, won: [0, 0], open: 0 },
      side = [0, 1].map((t) => list.filter((x) => x.team === t));
    for (let i = 0; i < Math.max(side[0].length, side[1].length); i++) {
      this.open(
        [first, 1 - first].map((t) => side[t][i] ?? { id: -1, team: t as 0 | 1 }),
        o,
        group.id,
      );
      group.open++;
    }
    this.state.groups.push(group);
  }
  /** The next match begins when everyone is ready, or when those who are have waited long enough. */
  private rematch(g: Game, late = false) {
    const s = this.state,
      all = g.group === undefined ? [g] : s.games.filter((x) => x.group === g.group),
      seats = all.flatMap((x) => x.seats).filter((x) => x >= 0),
      yes = seats.filter((x) => all.some((y) => y.again.includes(x)));
    const busy = s.groups.some((x) => x.id === g.group && x.open > 0);
    // two people wait for each other; a crowd does not wait for one sleepy friend
    if (yes.length < 2 || busy || (yes.length < seats.length && !(late && g.seats.length + all.length > 3))) return;
    this.keen.delete(g.group ?? -g.id);
    s.games = s.games.filter((x) => !all.includes(x));
    s.groups = s.groups.filter((x) => x.id !== g.group);
    all.forEach((x) => this.forget(x.id));
    // whoever went second goes first this time
    this.launch([...yes.slice(1), yes[0]], g.cfg);
    this.dirty = true;
  }
  private forget(game: number) {
    this.diaries.delete(game);
    this.diaries.delete(-game);
  }
  private open(
    who: { id: number; team: 0 | 1 }[],
    o: Pick<MatchConfig, 'mode' | 'variant' | 'difficulty' | 'assist'>,
    group?: number,
  ) {
    const id = this.nextThing++,
      alone = who.some((x) => x.id < 0),
      taken = who.map((x) => this.member(x.id)?.avatar);
    this.diaries.set(
      id,
      who.map(() => ({ n: 0, head: 0, c: [] })),
    );
    this.state.games.push({
      id,
      seats: who.map((x) => x.id),
      group,
      loaded: [],
      again: [],
      cfg: {
        matchId: `o${id}`,
        mode: o.mode,
        variant: o.variant,
        difficulty: o.difficulty,
        assist: o.assist,
        practice: false,
        seed: this.seed(),
        online: true,
        live: !alone && isLive(o.mode, o.variant),
        players: who.map((x, i) => {
          const m = this.member(x.id),
            spare = AVATARS.find((a) => !taken.includes(a) && isGirl(a) === (x.team === 0))!;
          return {
            id: `p${i + 1}`,
            displayName: m?.name ?? spare[0].toUpperCase() + spare.slice(1),
            avatar: m?.avatar ?? spare,
            wear: m?.wear ?? [],
            team: x.team,
            kind: m ? 'human' : 'bot',
            ready: true,
          };
        }),
      },
    });
    this.dirty = true;
  }
  private end(game: number, by: number, why: 'left' | 'lost') {
    const g = this.state.games.find((x) => x.id === game);
    if (!g?.seats.includes(by)) return;
    this.dirty = true;
    const p = g.seats.indexOf(by);
    g.again = g.again.filter((x) => x !== by);
    if (g.seats.length > 2 && g.seats.some((x) => x >= 0 && x !== by)) {
      // a big match goes on, with the computer in this seat from the last step everybody knows
      const d = this.diaries.get(g.id)![p];
      this.send(g.id);
      g.seats[p] = -1;
      const k = { n: d.n - d.c.length, head: d.head, c: d.c };
      for (const x of g.seats) this.to(x, { t: 'gone', g: g.id, p, by, k });
      if (g.again.length) this.rematch(g);
      return;
    }
    this.state.games = this.state.games.filter((x) => x !== g);
    const u = this.state.groups.find((x) => x.id === g.group);
    if (u && !this.diaries.get(-g.id)) u.open--;
    if (u && !this.state.games.some((x) => x.group === u.id)) this.state.groups = this.state.groups.filter((x) => x !== u);
    this.forget(g.id);
    for (const x of g.seats) if (x !== by) this.to(x, { t: 'out', g: g.id, by, why });
    const rest = this.state.games.find((x) => x.group !== undefined && x.group === g.group);
    if (rest?.again.length) this.rematch(rest);
  }
  private remove(id: number, why: 'left' | 'lost') {
    for (const g of this.state.games.filter((x) => x.seats.includes(id))) this.end(g.id, id, why);
    this.withdraw(id);
    this.flush();
    this.guests.find((g) => g.id === id)?.pipe?.close();
    this.guests = this.guests.filter((g) => g.id !== id);
    this.state.members = this.state.members.filter((m) => m.id !== id);
    this.places.delete(id);
    this.dirty = true;
  }
  /** Button presses go straight to the other people in the same game, and only from the seat they belong to. */
  private pass(m: GamePacket, by: number) {
    const g = this.state.games.find((x) => x.id === m.g);
    if (!g || g.seats[m.p] !== by) return;
    const d = this.diaries.get(g.id)?.[m.p],
      { k, p, s } = m;
    if (d && k.n <= d.n) {
      const fresh = k.c.slice(d.n - k.n);
      d.c.push(...fresh);
      d.n += fresh.length;
      if (d.c.length > LAST) d.c.splice(0, d.c.length - LAST);
      d.head = Math.max(d.head, k.head);
    }
    g.seats.forEach((x, i) => {
      if (x === by || x < 0) return;
      const o = this.out.get(x),
        one: Passed = { p, k, s, a: m.a[i] ?? 0, e: m.e[i] ?? null };
      if (o?.g === g.id) o.l.push(one);
      else this.out.set(x, { g: g.id, l: [one] });
    });
    if (g.seats.length <= 4) this.send(g.id);
  }
  private send(game?: number) {
    for (const [x, o] of this.out)
      if (game === undefined || o.g === game) {
        this.out.delete(x);
        this.to(x, { t: 'gs', g: o.g, l: o.l });
      }
  }
  private to(id: number, n: News) {
    if (id === 0) this.tell(n);
    else if (id > 0) this.guests.find((g) => g.id === id)?.pipe?.send(n);
  }
  private flush() {
    if (!this.dirty) return;
    this.dirty = false;
    const n: News = { t: 'state', s: structuredClone(this.state) };
    this.state.members.forEach((m) => this.to(m.id, n));
  }
  /** About ten times a second. */
  beat(now: number) {
    this.now = now;
    for (const g of [...this.guests]) {
      const q = now - g.heard;
      if (q > LIMITS.quiet) this.awake(g.id, false);
      for (const x of this.state.games.filter((x) => x.seats.length > 2 && x.seats.includes(g.id)))
        if (q > LIMITS.crowd) this.end(x.id, g.id, 'lost');
      if (q > (this.playing(g.id) ? LIMITS.gone : LIMITS.idle)) this.remove(g.id, 'lost');
    }
    for (const i of [...this.state.invites]) this.ripe(i);
    for (const [k, at] of [...this.keen]) {
      const x = this.state.games.find((y) => (y.group ?? -y.id) === k);
      if (!x) this.keen.delete(k);
      else if (now - at > LIMITS.again) this.rematch(x, true);
    }
    this.flush();
    this.send();
    if (this.state.members.length > 1 && this.moved.size) {
      const a = [...this.places].filter(([id]) => this.moved.has(id));
      this.moved.clear();
      this.state.members.forEach((m) => this.to(m.id, { t: 'ats', a }));
    }
  }
  close() {
    this.guests.forEach((g) => {
      g.pipe?.send({ t: 'bye' } satisfies News);
      g.pipe?.close();
    });
    this.guests = [];
  }
}
export const hello = (key: string, name: string, avatar: AvatarId, g?: number, wear: Wear = []): Hello => ({
  t: 'hi',
  v: PROTOCOL,
  key,
  name,
  avatar,
  wear,
  ...(g === undefined ? {} : { g }),
});

/* ---- room codes: short, easy to read aloud, no letters that look alike ---- */
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const makeCode = () => [...crypto.getRandomValues(new Uint32Array(5))].map((v) => ABC[v % ABC.length]).join('');
export const cleanCode = (v: string) => {
  const c = v.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === 5 && [...c].every((x) => ABC.includes(x)) ? c : null;
};
/** Accepts the code on its own or the whole link. */
export const codeFrom = (v: string) => cleanCode(/room=([a-z0-9]+)/i.exec(v)?.[1] ?? v);
