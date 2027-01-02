import { beforeEach, describe, expect, it } from 'vitest';
import { AVATARS, isGirl } from '@/games/core/types';
import {
  cleanName,
  codeFrom,
  hello,
  Host,
  LIMITS,
  makeCode,
  MAX_PEOPLE,
  type News,
  okGame,
  okNews,
  type RoomState,
} from '@/net/room';

const KEY = (n: number) => `secret-key-${n}`;
/** A guest on a pretend wire. Everything is turned into text and back, like on the real one. */
function phone(h: Host, n: number, name = `G${n}`, avatar: Parameters<typeof hello>[2] = 'dara', g?: number) {
  const got: News[] = [];
  let shut = false;
  const wire = h.connect({
    send: (m) => {
      const x: unknown = JSON.parse(JSON.stringify(m));
      expect(okNews(x), JSON.stringify(x)).toBe(true);
      got.push(x as News);
    },
    close: () => (shut = true),
  });
  const say = (m: unknown) => wire.receive(JSON.parse(JSON.stringify(m)));
  say(hello(KEY(n), name, avatar, g));
  return {
    got,
    say,
    drop: () => wire.closed(),
    get shut() {
      return shut;
    },
    get me() {
      return (got.find((x) => x.t === 'welcome') as { me: number } | undefined)?.me ?? -1;
    },
    get state() {
      return got.filter((x) => x.t === 'state').at(-1)!.s as RoomState;
    },
  };
}
const ASK = { t: 'ask', mode: 'teanh-proat', variant: 'classic', difficulty: 'normal', assist: false } as const;
describe('a room', () => {
  let h: Host, mine: News[], now: number;
  const beat = (s = 0.1) => h.beat((now += s));
  beforeEach(() => {
    mine = [];
    now = 1;
    h = new Host(
      { name: 'Sok', avatar: 'dara' },
      (n) => mine.push(n),
      () => 77,
    );
    beat();
  });
  it('gives people different faces while there are any, and lets in twenty', () => {
    // girls stay girls and boys stay boys
    const all = Array.from({ length: 19 }, (_, n) => phone(h, n + 1, undefined, n % 2 ? 'dara' : 'vannak'));
    beat();
    const faces = all[0].state.members.map((m) => m.avatar);
    expect(faces).toHaveLength(MAX_PEOPLE);
    expect(new Set(faces).size).toBe(AVATARS.length);
    expect(new Set(faces.slice(0, 8)).size).toBe(8);
    expect(phone(h, 99).got).toEqual([{ t: 'refused', why: 'full' }]);
  });
  it('refuses a different version instead of playing a broken match', () => {
    const got: unknown[] = [];
    h.connect({ send: (m) => got.push(m), close: () => {} }).receive({ ...hello(KEY(1), 'a', 'dara'), v: 99 });
    expect(got).toEqual([{ t: 'refused', why: 'version' }]);
    expect(h.state.members).toHaveLength(1);
  });
  it('asking, saying yes, loading and playing again', () => {
    const a = phone(h, 1),
      b = phone(h, 2);
    h.act(ASK);
    beat();
    const inv = a.state.invites[0];
    expect(inv).toMatchObject({ from: 0, yes: [0] });
    a.say({ t: 'yes', i: inv.id });
    beat();
    // somebody has not answered yet
    expect(h.state.games).toHaveLength(0);
    b.say({ t: 'no', i: inv.id });
    beat();
    let g = a.state.games[0];
    expect(a.state.invites).toHaveLength(0);
    expect(g.seats).toEqual([0, a.me]);
    expect(g.cfg).toMatchObject({ mode: 'teanh-proat', online: true, live: true, seed: 77 });
    expect(g.cfg.players.map((p) => p.displayName)).toEqual(['Sok', 'G1']);
    h.act({ t: 'loaded', g: g.id });
    a.say({ t: 'loaded', g: g.id });
    h.act({ t: 'again', g: g.id });
    a.say({ t: 'again', g: g.id });
    beat();
    g = b.state.games[0];
    expect(g.seats).toEqual([a.me, 0]);
    expect(g.loaded).toEqual([]);
  });
  it('the party game gathers everyone and waits for its host', () => {
    const p = [1, 2, 3].map((n) => phone(h, n));
    p[0].say({ ...ASK, mode: 'sdaech-chong', variant: 'challenges' });
    beat();
    const i = p[0].state.invites[0];
    p[0].say({ t: 'start', i: i.id });
    expect(h.state.games).toHaveLength(0);
    p[1].say({ t: 'yes', i: i.id });
    h.act({ t: 'yes', i: i.id });
    // only whoever asked can start it
    p[1].say({ t: 'start', i: i.id });
    expect(h.state.games).toHaveLength(0);
    p[0].say({ t: 'start', i: i.id });
    expect([...h.state.games[0].seats].sort()).toEqual([0, p[0].me, p[1].me]);
    expect(h.state.games[0].cfg.players).toHaveLength(3);
  });
  it('presses reach only the same game, and only from their own seat', () => {
    const a = phone(h, 1),
      b = phone(h, 2),
      c = phone(h, 3);
    a.say(ASK);
    beat();
    b.say({ t: 'yes', i: a.state.invites[0].id });
    a.say({ t: 'start', i: a.state.invites[0].id });
    beat();
    const m = {
        g: a.state.games[0].id,
        p: 0,
        k: { n: 0, head: 3, c: [[1, { t: 'down', k: 'left' }]] },
        a: [0, 0],
        s: 5,
        e: [null, null],
      },
      heard = (x: typeof a) => x.got.filter((n) => n.t === 'gs').length;
    a.say({ t: 'g', m });
    b.say({ t: 'g', m });
    c.say({ t: 'g', m });
    expect([heard(a), heard(b), heard(c)]).toEqual([0, 1, 0]);
    expect(mine.filter((n) => n.t === 'gs')).toHaveLength(0);
  });
  it('a dropped phone gets its own place back, and is let go after a while', () => {
    const a = phone(h, 1);
    h.act(ASK);
    beat();
    a.say({ t: 'yes', i: a.state.invites[0].id });
    a.drop();
    beat();
    expect(h.state.members[1].on).toBe(false);
    expect(h.state.games).toHaveLength(1);
    const again = phone(h, 1, undefined, undefined, h.state.games[0].id);
    expect(again.me).toBe(a.me);
    beat();
    expect(h.state.members.map((m) => m.on)).toEqual([true, true]);
    again.drop();
    beat(LIMITS.gone + 1);
    expect(h.state.games).toHaveLength(0);
    expect(h.state.members).toHaveLength(1);
    expect(mine.at(-3)).toMatchObject({ t: 'out', by: a.me, why: 'lost' });
  });
  it('leaving a game tells the other person', () => {
    const a = phone(h, 1);
    h.act(ASK);
    beat();
    a.say({ t: 'yes', i: a.state.invites[0].id });
    beat();
    h.act({ t: 'out', g: a.state.games[0].id });
    expect(a.got.at(-1)).toMatchObject({ t: 'out', by: 0, why: 'left' });
    h.close();
    expect(a.got.at(-1)).toEqual({ t: 'bye' });
    expect(a.shut).toBe(true);
  });
  /** everybody says yes to what the host asks */
  const gather = (n: number, ask: object = ASK) => {
    const p = Array.from({ length: n - 1 }, (_, i) => phone(h, i + 1, undefined, i % 2 ? 'sreypov' : 'rith'));
    h.act({ ...ASK, ...ask });
    beat();
    for (const x of p) x.say({ t: 'yes', i: h.state.invites[0].id });
    beat();
    return p;
  };
  it('three, seven and twenty friends all get into one match, girls against boys', () => {
    for (const n of [3, 7, 20]) {
      h = new Host(
        { name: 'Sok', avatar: 'dara' },
        (x) => mine.push(x),
        () => 77,
      );
      gather(n);
      expect(h.state.games).toHaveLength(1);
      const { seats, cfg } = h.state.games[0];
      expect([...seats].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
      const size = [0, 1].map((t) => cfg.players.filter((p) => p.team === t).length);
      expect(Math.abs(size[0] - size[1])).toBeLessThan(2);
      if (n === 20) for (const p of cfg.players) expect(isGirl(p.avatar)).toBe(p.team === 0);
      expect(cfg.players.every((p) => p.kind === 'human')).toBe(true);
    }
  });
  it('games for two run as pairs at the same time, and the pairs count together', () => {
    const p = gather(5, { mode: 'lort-antaek' });
    expect(h.state.games).toHaveLength(3);
    const u = h.state.groups[0];
    expect(u).toMatchObject({ won: [0, 0], open: 3 });
    // five people: one of them plays a computer friend, taking turns
    expect(h.state.games.flatMap((g) => g.seats).filter((x) => x < 0)).toHaveLength(1);
    for (const g of h.state.games) {
      expect(g.cfg.players.map((x) => x.team).sort()).toEqual([0, 1]);
      const s = g.seats.find((x) => x >= 0)!,
        say = (m: object) => (s ? p[s - 1].say(m) : h.act(m as never));
      say({ t: 'won', g: g.id, w: 1 });
      say({ t: 'won', g: g.id, w: 1 });
    }
    expect(h.state.groups[0]).toMatchObject({ won: [0, 3], open: 0 });
    const old = h.state.games.map((g) => g.id);
    for (const g of [...h.state.games])
      for (const s of g.seats)
        if (s > 0) p[s - 1].say({ t: 'again', g: g.id });
        else if (!s) h.act({ t: 'again', g: g.id });
    expect(h.state.games).toHaveLength(3);
    expect(h.state.games.every((g) => !old.includes(g.id))).toBe(true);
    expect(h.state.groups).toHaveLength(1);
  });
  it('a big match goes on when somebody leaves, and everybody hears from which moment', () => {
    const p = gather(4),
      g = h.state.games[0],
      seat = g.seats.indexOf(p[0].me),
      none = g.seats.map(() => 0);
    p[0].say({
      t: 'g',
      m: {
        g: g.id,
        p: seat,
        k: { n: 0, head: 50, c: [[9, { t: 'down', k: 'left' }]] },
        a: none,
        s: 1,
        e: g.seats.map(() => null),
      },
    });
    p[0].say({ t: 'out', g: g.id });
    beat();
    expect(h.state.games[0].seats[seat]).toBe(-1);
    for (const x of [p[1], p[2]])
      expect(x.got.find((n) => n.t === 'gone')).toMatchObject({ g: g.id, p: seat, by: p[0].me, k: { n: 0, head: 50 } });
    expect(mine.find((n) => n.t === 'gone')).toBeTruthy();
    // and a phone that only goes quiet is replaced after a few seconds
    p[1].drop();
    for (let i = 0; i < 12; i++) {
      p[2].say({ t: 'hb' });
      beat(1);
    }
    expect(h.state.games[0].seats.filter((x) => x < 0)).toHaveLength(2);
    expect(h.state.members.some((m) => m.id === p[1].me)).toBe(true);
  });
  it('a crowd does not wait for ever for one friend who does not press Again', () => {
    const p = gather(4),
      g = h.state.games[0].id;
    h.act({ t: 'again', g });
    p[0].say({ t: 'again', g });
    beat(1);
    expect(h.state.games[0].id).toBe(g);
    for (let i = 0; i < LIMITS.again + 1; i++) {
      p.forEach((x) => x.say({ t: 'hb' }));
      beat(1);
    }
    expect(h.state.games[0].id).not.toBe(g);
    expect(h.state.games[0].seats).toHaveLength(2);
  });
  it('ignores nonsense from another phone', () => {
    const a = phone(h, 1);
    beat();
    const before = JSON.stringify(h.state);
    for (const m of [
      null,
      7,
      'x',
      [],
      { t: 'ask', mode: 'nope' },
      { t: 'ask', mode: 'teanh-proat', variant: 'race', difficulty: 'normal', assist: false },
      { t: 'at', p: [1e99, 0, 0, 0, 0] },
      { t: 'yes', i: 'a' },
      { t: 'g', m: { g: 1 } },
      { t: 'me', name: 5, avatar: 'dara' },
      { t: '__proto__' },
    ])
      a.say(m);
    beat();
    expect(JSON.stringify(h.state)).toBe(before);
    expect(okGame({ g: 1, p: 0, k: { n: 0, head: 1, c: [[1, { t: 'down', k: 'explode' }]] }, a: [], s: 0, e: [] })).toBe(false);
  });
  it('shows everyone what the others wear, in the village and in the match, and drops what does not exist', () => {
    const a = phone(h, 1);
    beat();
    a.say({ t: 'me', name: 'G1', avatar: 'sreypov', wear: ['hat-gold', 'neck-red'] });
    beat();
    expect(h.state.members[1].wear).toEqual(['hat-gold', 'neck-red']);
    expect(a.state.members[1].wear).toEqual(['hat-gold', 'neck-red']);
    a.say({ t: 'me', name: 'G1', avatar: 'sreypov', wear: ['hat-gold', 'hat-palm'] });
    beat();
    expect(h.state.members[1].wear).toEqual(['hat-gold']);
    for (const wear of [['<b>'], 'hat-gold', Array(99).fill('hat-gold'), undefined])
      a.say({ t: 'me', name: 'X', avatar: 'sreypov', wear });
    beat();
    expect(h.state.members[1]).toMatchObject({ name: 'G1', wear: ['hat-gold'] });
    a.say(ASK);
    beat();
    h.act({ t: 'yes', i: h.state.invites[0].id });
    beat();
    const g = h.state.games[0] ?? null;
    if (g) expect(g.cfg.players.map((p) => p.wear).flat()).toEqual(['hat-gold']);
    else expect(h.state.invites).toHaveLength(1);
  });
});
describe('codes and names', () => {
  it('codes are five clear characters, alone or inside a link', () => {
    const c = makeCode();
    expect(c).toMatch(/^[A-HJKMNP-Z2-9]{5}$/);
    expect(codeFrom(` ${c.toLowerCase()} `)).toBe(c);
    expect(codeFrom(`https://x.test/Khmer/#room=${c}`)).toBe(c);
    expect(codeFrom('ABC')).toBeNull();
    expect(codeFrom('O0I1L')).toBeNull();
  });
  it('names are short and carry no hidden characters', () => {
    expect(cleanName('  Sok\u0000\u202e  ')).toBe('Sok');
    expect([...cleanName('ក'.repeat(40))]).toHaveLength(16);
    expect(cleanName(undefined)).toBe('');
  });
});
