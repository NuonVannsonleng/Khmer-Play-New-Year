import {
  AVATARS,
  type AvatarId,
  type Cmd,
  type Difficulty,
  type GameModeId,
  type MatchConfig,
  MODE_IDS,
  type VariantId,
} from '@/games/core/types';
import { isLive, MODES } from '@/games/registry';
import type { Packet } from './loop';

/**
 * A room is one person's phone that everybody else connects to. That phone keeps the list of who is here,
 * who is asking whom to play, and which games are on. The others send wishes and receive the list.
 * Nothing in here knows how the phones are connected, so tests can use pretend wires.
 */
export const PROTOCOL = 1;
export const MAX_PEOPLE = AVATARS.length;
/** seconds */
export const LIMITS = { quiet: 7, gone: 45, idle: 120 } as const;

export interface Member {
  id: number;
  name: string;
  avatar: AvatarId;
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
  /** member behind each seat */ seats: number[];
  loaded: number[];
  again: number[];
}
export interface RoomState {
  members: Member[];
  invites: Invite[];
  games: Game[];
}
/** x, y, z, direction, speed */
export type Place = [number, number, number, number, number];
export interface GamePacket {
  g: number;
  p: number;
  k: Packet;
  /** how many presses of each seat have arrived here */ a: number[];
  /** sender's clock, for measuring the delay */ s: number;
  /** the last clock received from each seat, and how long ago */ e: ([number, number] | null)[];
}
export type Wish =
  | { t: 'me'; name: string; avatar: AvatarId }
  | { t: 'ask'; mode: GameModeId; variant: VariantId; difficulty: Difficulty; assist: boolean }
  | { t: 'yes' | 'no' | 'start' | 'cancel'; i: number }
  | { t: 'loaded' | 'again' | 'out'; g: number }
  | { t: 'at'; p: Place }
  | { t: 'g'; m: GamePacket }
  | { t: 'hb' }
  | { t: 'bye' };
type Hello = { t: 'hi'; v: number; key: string; name: string; avatar: AvatarId };
export type Refusal = 'version' | 'full';
export type News =
  | { t: 'welcome'; me: number }
  | { t: 'refused'; why: Refusal }
  | { t: 'state'; s: RoomState }
  | { t: 'ats'; a: [number, Place][] }
  | { t: 'g'; m: GamePacket }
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
    m.e.every((x) => x === null || (Array.isArray(x) && num(x[0], 0, 1e15) && num(x[1], 0, 1e15))) &&
    okPacket(m.k)
  );
}
const okPlace = (p: unknown): p is Place =>
  Array.isArray(p) &&
  p.length === 5 &&
  num(p[0], -40, 40) &&
  num(p[1], -2, 8) &&
  num(p[2], -40, 40) &&
  num(p[3], -99, 99) &&
  num(p[4], 0, 20);
function okWish(m: unknown): m is Wish {
  if (!isObj(m)) return false;
  switch (m.t) {
    case 'me':
      return typeof m.name === 'string' && one(m.avatar, AVATARS);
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
const ints = (v: unknown) => Array.isArray(v) && v.length <= MAX_PEOPLE && v.every((x) => int(x));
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
    c.live === isLive(c.mode, c.variant) &&
    Array.isArray(c.players) &&
    c.players.length >= 2 &&
    c.players.length <= (c.variant === 'challenges' ? MAX_PEOPLE : 2) &&
    c.players.every((p) => isObj(p) && p.kind === 'human' && typeof p.displayName === 'string' && one(p.avatar, AVATARS))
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
        s.members.every((x) => isObj(x) && int(x.id) && typeof x.name === 'string' && one(x.avatar, AVATARS)) &&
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
        s.games.every((x) => isObj(x) && int(x.id) && okCfg(x.cfg) && ints(x.seats) && ints(x.loaded) && ints(x.again))
      );
    }
    case 'ats':
      return Array.isArray(m.a) && m.a.length <= MAX_PEOPLE && m.a.every((x) => Array.isArray(x) && int(x[0]) && okPlace(x[1]));
    case 'g':
      return okGame(m.m);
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
const party = (v: VariantId) => v === 'challenges';

/** The phone that made the room. It takes part like everybody else, as member 0. */
export class Host {
  readonly me = 0;
  readonly state: RoomState = { members: [], invites: [], games: [] };
  private guests: Guest[] = [];
  private places = new Map<number, Place>();
  private dirty = true;
  private nextId = 1;
  private nextThing = 1;
  private now = 0;
  constructor(
    self: { name: string; avatar: AvatarId },
    private tell: (n: News) => void,
    private seed: () => number,
  ) {
    this.state.members.push({ id: 0, name: cleanName(self.name), avatar: self.avatar, on: true });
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
      this.state.members.push({ id: g.id, name: cleanName(h.name), avatar: this.free(h.avatar), on: true });
    }
    g.heard = this.now;
    this.awake(g.id, true);
    pipe.send({ t: 'welcome', me: g.id } satisfies News);
    this.dirty = true;
    return g;
  }
  /** Six friends, six faces: nobody looks like anybody else. */
  private free(want: AvatarId, not = -1): AvatarId {
    const used = new Set(this.state.members.filter((m) => m.id !== not).map((m) => m.avatar));
    return used.has(want) ? AVATARS.find((a) => !used.has(a))! : want;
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
        me.name = cleanName(w.name);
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
        if (!party(i.variant)) this.begin(i);
        break;
      }
      case 'no': {
        const i = s.invites.find((x) => x.id === w.i);
        if (!i || i.from === by) return;
        i.yes = i.yes.filter((x) => x !== by);
        if (!i.no.includes(by)) i.no.push(by);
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
        if (w.t === 'again' && g.seats.every((x) => g.again.includes(x))) {
          s.games = s.games.filter((x) => x !== g);
          // whoever went second goes first this time
          this.open([...g.seats.slice(1), g.seats[0]], g.cfg);
        }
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
  private begin(i: Invite) {
    const who = i.yes.filter((x) => this.member(x) && !this.playing(x));
    if (who.length < 2 || who[0] !== i.from) return;
    who.forEach((x) => this.withdraw(x));
    this.open(who, i);
  }
  private open(who: number[], o: Pick<MatchConfig, 'mode' | 'variant' | 'difficulty' | 'assist'>) {
    const id = this.nextThing++;
    this.state.games.push({
      id,
      seats: who,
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
        live: isLive(o.mode, o.variant),
        players: who.map((x, i) => {
          const m = this.member(x)!;
          return { id: `p${i + 1}`, displayName: m.name, avatar: m.avatar, team: (i % 2) as 0 | 1, kind: 'human', ready: true };
        }),
      },
    });
    this.dirty = true;
  }
  private end(game: number, by: number, why: 'left' | 'lost') {
    const g = this.state.games.find((x) => x.id === game);
    if (!g?.seats.includes(by)) return;
    this.state.games = this.state.games.filter((x) => x !== g);
    for (const x of g.seats) if (x !== by) this.to(x, { t: 'out', g: g.id, by, why });
    this.dirty = true;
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
    for (const x of g.seats) if (x !== by) this.to(x, { t: 'g', m });
  }
  private to(id: number, n: News) {
    if (id === 0) this.tell(n);
    else this.guests.find((g) => g.id === id)?.pipe?.send(n);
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
      if (q > (this.playing(g.id) ? LIMITS.gone : LIMITS.idle)) this.remove(g.id, 'lost');
    }
    this.flush();
    if (this.state.members.length > 1) {
      const a = [...this.places];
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
export const hello = (key: string, name: string, avatar: AvatarId): Hello => ({ t: 'hi', v: PROTOCOL, key, name, avatar });

/* ---- room codes: short, easy to read aloud, no letters that look alike ---- */
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const makeCode = () => [...crypto.getRandomValues(new Uint32Array(5))].map((v) => ABC[v % ABC.length]).join('');
export const cleanCode = (v: string) => {
  const c = v.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === 5 && [...c].every((x) => ABC.includes(x)) ? c : null;
};
/** Accepts the code on its own or the whole link. */
export const codeFrom = (v: string) => cleanCode(/room=([a-z0-9]+)/i.exec(v)?.[1] ?? v);
