import { mkdirSync } from 'node:fs';
import { launch } from './lib';
import { begin, host, join, play, same, st } from './online';

/* The awkward parts of playing online: joining, drops, reloads, leaving, parties. Saves pictures to .scratch/online. */
const K = 'window.khmerPlay',
  dir = '.scratch/online';
mkdirSync(dir, { recursive: true });
const b = await launch();
let bad = 0;
const check = (name: string, ok: unknown, more: unknown = '') => {
  if (!ok) bad++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify(more));
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const seats = (name: string, avatar: string) => ({
  seats: [
    { name, avatar },
    { name: '', avatar: 'bopha' },
  ],
});
const A = await host(b, [1280, 800], seats('Sok', 'dara')),
  code = (await st(A.page)).code;
await wait(500);
await A.page.screenshot({ path: `${dir}/1-room.png` });
await A.page.keyboard.press('Escape');
const B = await join(b, code, [390, 844], { locale: 'km', ...seats('ស្រីពៅ', 'dara') }, true),
  C = await join(b, code, [844, 390], seats('Vannak', 'vannak'), true);
await wait(1500);
check(
  'three people see each other',
  (await Promise.all([A, B, C].map((x) => st(x.page)))).every((s) => s.people === 3),
);
const faces = await A.page.evaluate(`${K}.net.getState().room.members.map((m) => m.avatar)`);
check('everyone has a different face', new Set(faces as string[]).size === 3, faces);
for (const x of [B, C]) await x.page.keyboard.press('Escape');
// walk about, and see it on the other phones
await B.page.evaluate(`${K}.director.village.walker.goal = { x: 1.2, z: 9.8, near: 0.2 }`);
await C.page.evaluate(`${K}.director.village.walker.goal = { x: -1.4, z: 9.6, near: 0.2 }`);
await wait(2600);
const seen = (await A.page.evaluate(
  `[...${K}.director.village.folk.values()].map((f) => [f.at?.x, f.at?.z, f.actor?.group.visible])`,
)) as [number, number, boolean][];
check(
  'friends walk in my village',
  seen.length === 2 && seen.every((f) => f[2]) && Math.abs(seen[0][0] - 1.2) < 0.5 && Math.abs(seen[1][0] + 1.4) < 0.5,
  seen,
);
await A.page.screenshot({ path: `${dir}/2-village.png` });
await B.page.screenshot({ path: `${dir}/2-village-phone.png` });
// one of them joins the circle dance, and everyone sees it in the same place
await B.page.evaluate(`${K}.session.menu(false)`);
await B.page.evaluate(`${K}.director.village.dance(true)`);
await wait(2600);
const dancers = await Promise.all(
  [A, C].map((x) =>
    x.page.evaluate(
      `[...${K}.director.village.folk.values()].filter((f) => f.to?.[4] < 0).map((f) => [f.at.x, f.at.z, !!f.actor.modify])`,
    ),
  ),
);
check(
  'the dance is seen on the other phones, in step',
  (dancers as [number, number, boolean][][]).every(
    (d) => d.length === 1 && d[0][2] && Math.abs(Math.hypot(d[0][0], d[0][1] - 5.6) - 2.75) < 0.1,
  ),
  dancers,
);
await A.page.screenshot({ path: `${dir}/2-dance.png` });
await B.page.evaluate(`${K}.director.village.dance(false)`);
// something from the shop is seen by everyone
await B.page.evaluate(`(() => {
  const p = ${K}.prefs.getState();
  p.set({ purse: { ...p.purse, coins: 500 } });
  ${K}.session.overlay({ kind: 'shop' });
})()`);
await B.page.click('[data-good="hat-lotus"]');
await B.page.click('[data-buy]');
await B.page.keyboard.press('Escape');
await wait(900);
const hats = await Promise.all(
  [A, C].map((x) => x.page.evaluate(`[...${K}.director.village.folk.values()].map((f) => [...f.actor.worn.keys()].join())`)),
);
check(
  'a new hat is seen on the other phones',
  (hats as string[][]).every((h) => h.filter((x) => x === 'hat-lotus').length === 1),
  hats,
);
await A.page.screenshot({ path: `${dir}/2-hat.png` });
// an invitation, declined by one and taken by the other
await A.page.evaluate(`${K}.session.goTo('lort-antaek')`);
await A.page.waitForFunction(`${K}.store.getState().near === 'lort-antaek'`);
await wait(400);
await A.page.screenshot({ path: `${dir}/3-join.png` });
await A.page.click('.join .btn-main');
await wait(400);
await A.page.screenshot({ path: `${dir}/3-setup.png` });
await A.page.click('dialog button[type=submit]');
await B.page.waitForSelector('[data-yes]');
await wait(300);
await A.page.screenshot({ path: `${dir}/4-asked.png` });
await B.page.screenshot({ path: `${dir}/4-invited.png` });
await C.page.screenshot({ path: `${dir}/4-invited-side.png` });
await B.page.click('[data-yes]');
await A.page.waitForSelector('.net-card [data-start]');
await wait(300);
await A.page.screenshot({ path: `${dir}/4-start.png` });
check('one yes of two: it waits until the host presses start', (await st(A.page)).screen === 'hub');
await A.page.click('.net-card [data-start]');
await B.page.waitForFunction(`${K}.store.getState().status === 'active'`, null, { timeout: 25000 });
await wait(1200);
check('the invitation is gone for the third person', (await C.page.locator('[data-yes]').count()) === 0);
const inMatch = await A.page.evaluate(`(() => {
  let n = 0;
  ${K}.director.match.root.traverse((o) => o.name === 'hat-lotus' && n++);
  return n;
})()`);
check('and in the match', inMatch === 1, inMatch);
await A.page.screenshot({ path: `${dir}/5-match.png` });
await B.page.screenshot({ path: `${dir}/5-match-phone.png` });
// the connection breaks in the middle and comes back
const before = await st(B.page);
await B.page.evaluate(() => window.dispatchEvent(new Event('online')));
await wait(300);
const r = play([A.page, B.page], 150000);
await wait(6000);
const after = await st(B.page);
check('a broken connection comes back by itself', after.net === 'in' && after.tick > before.tick, [before, after]);
const s = await r;
check('and the match ends the same on both phones', same(s), s);
await wait(600);
await B.page.screenshot({ path: `${dir}/6-result-phone.png` });
// again, then one leaves
await A.page.click('.result-card .btn-main');
await wait(500);
await A.page.screenshot({ path: `${dir}/6-again.png` });
await B.page.click('.result-card .btn-main');
await B.page.waitForFunction(`${K}.store.getState().status === 'active'`, null, { timeout: 25000 });
check('playing again swaps who begins', (await st(A.page)).me === 1);
await B.page.evaluate(`${K}.session.exit()`);
await A.page.waitForFunction(`${K}.store.getState().screen === 'hub'`);
check('when one leaves, the other is told', (await st(A.page)).notice === 'net.left', await st(A.page));
// turn by turn: what the watcher sees
await begin(A.page, [B.page], 'bos-angkunh', 'classic');
await B.page.waitForFunction(`${K}.director.match?.sim.tick > 60`, null, { timeout: 25000 });
await wait(600);
await B.page.screenshot({ path: `${dir}/7-watching-phone.png` });
check('a watcher has no buttons', (await B.page.locator('[data-pad]').count()) === 0);
// a guest closes the page in the middle
await B.page.close();
await A.page.evaluate(`${K}.session.exit()`);
await A.page.waitForFunction(`${K}.store.getState().screen === 'hub'`);
// three people, one party
await wait(500);
await begin(A.page, [C.page], 'sdaech-chong', 'challenges');
const p = await play([A.page, C.page], 200000);
check('the party game works online', same(p), p);
await A.page.evaluate(`${K}.session.exit()`);
// the room closes
await wait(400);
await A.page.evaluate(`${K}.online.leave()`);
await C.page.waitForFunction(`${K}.net.getState().status === 'off'`, null, { timeout: 15000 });
check('closing the room tells everyone', (await st(C.page)).notice === 'net.closed');
const e = [...A.errors, ...C.errors, ...B.errors].filter((x) => !/favicon/.test(x));
check('no page errors', e.length === 0, e.slice(0, 4));
await b.close();
process.exit(bad ? 1 : 0);
