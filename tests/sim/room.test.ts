import { beforeEach, describe, expect, it } from 'vitest';
import { cleanName, codeFrom, hello, Host, LIMITS, makeCode, type News, okGame, okNews, type RoomState } from '@/net/room';

const KEY = (n: number) => `secret-key-${n}`;
/** A guest on a pretend wire. Everything is turned into text and back, like on the real one. */
function phone(h: Host, n: number, name = `G${n}`, avatar: Parameters<typeof hello>[2] = 'dara') {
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
  say(hello(KEY(n), name, avatar));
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
  it('gives every person a different face and lets in six', () => {
    const all = [1, 2, 3, 4, 5].map((n) => phone(h, n));
    beat();
    const faces = all[0].state.members.map((m) => m.avatar);
    expect(new Set(faces).size).toBe(6);
    expect(phone(h, 9).got).toEqual([{ t: 'refused', why: 'full' }]);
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
    // too late: that game is taken
    b.say({ t: 'yes', i: inv.id });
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
    p[2].say({ t: 'no', i: i.id });
    h.act({ t: 'yes', i: i.id });
    // only whoever asked can start it
    p[1].say({ t: 'start', i: i.id });
    expect(h.state.games).toHaveLength(0);
    p[0].say({ t: 'start', i: i.id });
    expect(h.state.games[0].seats).toEqual([p[0].me, p[1].me, 0]);
  });
  it('presses reach only the same game, and only from their own seat', () => {
    const a = phone(h, 1),
      b = phone(h, 2),
      c = phone(h, 3);
    a.say(ASK);
    beat();
    b.say({ t: 'yes', i: a.state.invites[0].id });
    beat();
    const m = {
        g: a.state.games[0].id,
        p: 0,
        k: { n: 0, head: 3, c: [[1, { t: 'down', k: 'left' }]] },
        a: [0, 0],
        s: 5,
        e: [null, null],
      },
      heard = (x: typeof a) => x.got.filter((n) => n.t === 'g').length;
    a.say({ t: 'g', m });
    b.say({ t: 'g', m });
    c.say({ t: 'g', m });
    expect([heard(a), heard(b), heard(c)]).toEqual([0, 1, 0]);
    expect(mine.filter((n) => n.t === 'g')).toHaveLength(0);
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
    const again = phone(h, 1);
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
