import { create } from 'zustand';
import type { CopyKey } from '@/i18n/en';
import { translate } from '@/i18n';
import type { Difficulty, GameModeId, Params, VariantId } from '@/games/core/types';
import { usePrefs } from '@/store/prefs';
import { getDirector, session, useSession } from '@/store/session';
import type { Packet } from './loop';
import { guestLine, hostLine, type Line, type Trouble } from './line';
import {
  cleanCode,
  cleanName,
  type Game,
  hello,
  Host,
  LIMITS,
  makeCode,
  type News,
  okNews,
  type Passed,
  type Pipe,
  type Place,
  type RoomState,
  type Wish,
} from './room';

interface NetState {
  /** opening and joining may take a while: the friend's phone could be asleep */ status: 'off' | 'opening' | 'joining' | 'in';
  host: boolean;
  code: string;
  me: number;
  room: RoomState | null;
  trouble: Trouble | null;
  /** we were in, and are trying to get back */ lost: boolean;
  notice: { k: CopyKey; p?: Params; id: number } | null;
}
export const useNet = create<NetState>()(() => ({
  status: 'off',
  host: false,
  code: '',
  me: -1,
  room: null,
  trouble: null,
  lost: false,
  notice: null,
}));
const get = useNet.getState,
  set = useNet.setState;
const KEEP = 'khmer-play-room';
let line: Line | null = null,
  host: Host | null = null,
  pipe: Pipe | null = null,
  timer = 0,
  heard = 0,
  spoke = 0,
  noticeId = 0,
  lastPlace = '',
  dressed: unknown = null;
/** the online match on this phone */
let game: {
    id: number;
    seat: number;
    seats: number[];
    begun: boolean;
    /** who left a big match before it was ready here */ gone: [number, Packet][];
  } | null = null,
  acks: number[] = [],
  ackAt = 0,
  sentAt = 0,
  clocks: ([number, number] | null)[] = [];

const sec = () => performance.now() / 1000;
/** the name others see: your own, or the friend you chose */
const myName = () => {
  const p = usePrefs.getState(),
    s = p.seats[0];
  return cleanName(s.name) || translate(p.locale, `who.${s.avatar}` as CopyKey);
};
const say = (k: CopyKey, p?: Params) => set({ notice: { k, p, id: ++noticeId } });
const nameOf = (id: number) => get().room?.members.find((m) => m.id === id)?.name ?? '';
/** a secret only this tab knows, so that a dropped phone gets its own place back */
const key = () => {
  try {
    const had = sessionStorage.getItem(`${KEEP}-key`);
    if (had) return had;
    const k = crypto.randomUUID();
    sessionStorage.setItem(`${KEEP}-key`, k);
    return k;
  } catch {
    return (fallback ??= crypto.randomUUID?.() ?? String(Math.random()).slice(2).padEnd(12, '7'));
  }
};
let fallback: string | null = null;
const remember = (code: string, mine: boolean) => {
  try {
    if (code) sessionStorage.setItem(KEEP, JSON.stringify({ code, mine }));
    else sessionStorage.removeItem(KEEP);
  } catch {
    /* storage off */
  }
  const u = new URL(location.href);
  u.hash = code ? `room=${code}` : '';
  history.replaceState(history.state, '', u);
};
export const roomLink = (code: string) => {
  const u = new URL(location.href);
  u.search = '';
  u.hash = `room=${code}`;
  return u.toString();
};
const wish = (w: Wish) => {
  if (host) host.act(w);
  else {
    spoke = sec();
    pipe?.send(w);
  }
};

function news(n: News) {
  heard = sec();
  switch (n.t) {
    case 'welcome':
      set({ me: n.me, status: 'in', trouble: null, lost: false });
      lastPlace = '';
      break;
    case 'refused':
      shut();
      say(n.why === 'full' ? 'net.full' : 'net.version');
      break;
    case 'state':
      update(n.s);
      break;
    case 'ats':
      getDirector()?.village.move(n.a.filter(([id]) => id !== get().me));
      break;
    case 'gs':
      if (game?.id === n.g) n.l.forEach(take);
      break;
    case 'gone':
      if (game?.id !== n.g) break;
      game.gone.push([n.p, n.k]);
      say('net.stand', { name: nameOf(n.by) });
      break;
    case 'out':
      if (game?.id === n.g) {
        const name = nameOf(n.by);
        game = null;
        session.exit();
        say(n.why === 'left' ? 'net.left' : 'net.dropped', { name });
      }
      break;
    case 'bye':
      shut();
      say('net.closed');
      break;
  }
}
function update(s: RoomState) {
  const { me, room: old } = get();
  set({ room: s });
  const self = s.members.find((m) => m.id === me);
  if (old && self)
    for (const m of s.members) if (m.id !== me && !old.members.some((x) => x.id === m.id)) say('net.came', { name: m.name });
  if (old)
    for (const m of old.members) if (m.id !== me && !s.members.some((x) => x.id === m.id)) say('net.went', { name: m.name });
  // the room decides who looks like whom when two people want the same face
  const mine = usePrefs.getState().seats[0].avatar;
  if (self && self.avatar !== mine) void session.become(self.avatar);
  dress();
  const g = s.games.find((x) => x.seats.includes(me)) ?? null;
  if (!g) {
    if (game) {
      game = null;
      session.exit();
      say('net.ended');
    }
    return;
  }
  if (game?.id !== g.id) play(g);
  if (game && !game.begun && g.seats.every((x) => x < 0 || g.loaded.includes(x))) {
    game.begun = true;
    session.beginOnline();
  }
  if (game) game.seats = g.seats;
  useSession.setState({ again: g.again.map((x) => g.seats.indexOf(x)) });
}
function play(g: Game) {
  const seat = g.seats.indexOf(get().me);
  game = { id: g.id, seat, seats: g.seats, begun: false, gone: [] };
  acks = g.seats.map(() => 0);
  clocks = g.seats.map(() => null);
  ackAt = sec();
  void session.openOnline(g.cfg, {
    me: seat,
    loaded: () => wish({ t: 'loaded', g: g.id }),
    again: () => wish({ t: 'again', g: g.id }),
    leave: () => {
      if (game?.id !== g.id) return;
      game = null;
      wish({ t: 'out', g: g.id });
    },
    over: (w) => wish({ t: 'won', g: g.id, w }),
    frame,
  });
}
/** About twenty times a second, tell the others what was pressed and how far we are. */
function frame() {
  const net = getDirector()?.match?.net,
    now = sec();
  if (!game || !net) return;
  for (const [p, k] of game.gone.splice(0)) getDirector()?.gone(p, k);
  if (net.desync) return apart();
  const many = game.seats.length > 4,
    // in a crowd, those who only watch have little to say
    wait = !many ? 0.045 : net.sim.live ? 0.08 : net.canAct ? 0.06 : 0.35;
  if (!game.begun || now - sentAt < wait) return;
  sentAt = now;
  const me = game.seat,
    low = Math.min(...acks.filter((_, i) => i !== me && game!.seats[i] >= 0));
  // something got lost on the way: begin again from what they have
  if (low < net.said && now - ackAt > Math.max(many ? 1.5 : 0.5, net.delay * 5)) {
    net.resend(low);
    ackAt = now;
  } else if (low >= net.said) ackAt = now;
  const ms = Math.round(now * 1000);
  wish({
    t: 'g',
    m: {
      g: game.id,
      p: me,
      k: net.packet(),
      a: game.seats.map((_, i) => (i === me ? 0 : net.has(i))),
      s: ms,
      e: clocks.map((c) => (c ? [c[0], Math.max(0, ms - c[1])] : null)),
    },
  });
}
/** The phones no longer agree about the match. */
function apart() {
  if (!game) return;
  const g = game;
  game = null;
  wish({ t: 'out', g: g.id });
  session.exit();
  say('net.desync');
}
function take(m: Passed) {
  const d = getDirector(),
    net = d?.match?.net;
  if (!game || !net || m.p === game.seat || m.p >= game.seats.length) return;
  const ms = sec() * 1000,
    back = m.e,
    got = m.a;
  clocks[m.p] = [m.s, Math.round(ms)];
  if (back) {
    const trip = ms - back[0] - back[1];
    if (trip >= 0 && trip < 5000) net.delay += (trip / 2000 - net.delay) * 0.1;
  }
  if (got > acks[m.p]) {
    acks[m.p] = got;
    ackAt = sec();
  }
  d.receive(m.p, m.k);
  if (net.desync) apart();
}
/** Put the others in the village, again whenever the 3D scene was rebuilt. */
function dress() {
  const d = getDirector();
  dressed = d;
  const { room, me } = get();
  d?.village.people((room?.members ?? []).filter((m) => m.id !== me));
}
function beat() {
  const now = sec(),
    d = getDirector();
  if (d !== dressed) dress();
  host?.beat(now);
  if (get().status !== 'in') return;
  if (d?.village.player && useSession.getState().screen === 'hub') {
    const w = d.village.walker,
      p = [w.x, w.y, w.z, w.yaw, d.village.romvong.on ? -1 - d.village.romvong.slot : w.speed].map(
        (v) => Math.round(v * 100) / 100,
      ) as Place,
      txt = p.join();
    if (txt !== lastPlace) {
      lastPlace = txt;
      wish({ t: 'at', p });
    }
  }
  if (host) return;
  if (now - spoke > 1.5) wish({ t: 'hb' });
  if (!get().lost && now - heard > LIMITS.quiet) line?.retry();
}
function begin() {
  clearInterval(timer);
  timer = window.setInterval(beat, 100);
}
/** Close everything on this side. */
function shut() {
  clearInterval(timer);
  line?.close();
  host?.close();
  line = host = pipe = null;
  const was = game;
  game = null;
  if (was) session.exit();
  set({ status: 'off', host: false, code: '', me: -1, room: null, trouble: null, lost: false });
  remember('', false);
  getDirector()?.village.people([]);
}
/** The state only arrives when it changes, so the host keeps hearing itself through the same door as everyone else. */
function makeHost(code: string, tries: number) {
  host = new Host(
    { name: myName(), avatar: usePrefs.getState().seats[0].avatar, wear: usePrefs.getState().purse.wear },
    news,
    () => Math.floor(Math.random() * 1_000_000),
  );
  const h = host;
  line = hostLine(code, {
    open() {
      if (h !== host) return;
      set({ status: 'in', me: 0, trouble: null });
      remember(code, true);
    },
    wire: (p) => h.connect(p),
    taken() {
      if (h !== host) return;
      line?.close();
      // after a reload the old address may still be held for a moment; otherwise take another code
      if (tries > 0)
        window.setTimeout(() => {
          if (h === host) makeHost(code, tries - 1);
        }, 1500);
      else {
        const c = makeCode();
        set({ code: c });
        makeHost(c, 0);
      }
    },
    trouble: (t) => set({ trouble: t }),
  });
  begin();
}
export const online = {
  make(code = makeCode(), again = false) {
    if (get().status !== 'off') return;
    set({ status: 'opening', host: true, code, me: 0, trouble: null, notice: null });
    makeHost(code, again ? 4 : 0);
  },
  join(raw: string) {
    const code = cleanCode(raw);
    if (!code || get().status !== 'off') return false;
    set({ status: 'joining', host: false, code, trouble: null, notice: null });
    line = guestLine(code, {
      open(p) {
        pipe = p;
        heard = spoke = sec();
        p.send(hello(key(), myName(), usePrefs.getState().seats[0].avatar, game?.id, usePrefs.getState().purse.wear));
        remember(code, false);
      },
      receive: (m) => {
        if (okNews(m)) news(m);
      },
      lost() {
        pipe = null;
        if (get().status === 'in') set({ lost: true });
      },
      trouble: (t) => set({ trouble: t }),
    });
    begin();
    return true;
  },
  leave() {
    if (!host) wish({ t: 'bye' });
    shut();
  },
  /** After a reload, or when the page was opened from a friend's link. */
  resume(): string | null {
    const code = cleanCode(/room=(\w+)/i.exec(location.hash)?.[1] ?? '');
    if (!code) return null;
    try {
      const was = JSON.parse(sessionStorage.getItem(KEEP) ?? 'null') as { code?: string; mine?: boolean } | null;
      if (was?.code === code) {
        if (was.mine) online.make(code, true);
        else online.join(code);
        return null;
      }
    } catch {
      /* storage off */
    }
    return code;
  },
  /** Your name, face or clothes changed. */
  me() {
    if (get().status === 'in')
      wish({ t: 'me', name: myName(), avatar: usePrefs.getState().seats[0].avatar, wear: usePrefs.getState().purse.wear });
  },
  ask: (mode: GameModeId, variant: VariantId, difficulty: Difficulty, assist: boolean) =>
    wish({ t: 'ask', mode, variant, difficulty, assist }),
  yes: (i: number) => wish({ t: 'yes', i }),
  no: (i: number) => wish({ t: 'no', i }),
  start: (i: number) => wish({ t: 'start', i }),
  cancel: (i: number) => wish({ t: 'cancel', i }),
  clearNotice: (id: number) => {
    if (get().notice?.id === id) set({ notice: null });
  },
};
