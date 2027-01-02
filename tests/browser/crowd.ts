import { mkdirSync } from 'node:fs';
import { MODES } from '../../src/games/registry';
import { begin, host, join, play, st } from './online';
import { launch } from './lib';

/*
 * Three or more browsers in one room, all in the same game. Every mode is asked for and answered with real clicks.
 * Usage: tsx tests/browser/crowd.ts people mode:variant[,mode:variant] [--leave] [--real] [--out dir]  (--real: at normal speed)
 */
const [count, list] = process.argv.slice(2),
  flag = (k: string) => process.argv.includes(k),
  out = flag('--out') ? process.argv[process.argv.indexOf('--out') + 1] : null,
  n = Number(count),
  want = list === 'all' ? Object.entries(MODES).flatMap(([m, x]) => x.variants.map((v) => `${m}:${v}`)) : list.split(',');
if (out) mkdirSync(out, { recursive: true });
const b = await launch();
let bad = 0;
const say = (ok: boolean, text: string) => {
  if (!ok) bad++;
  console.log(ok ? 'ok  ' : 'FAIL', text);
};
try {
  const A = await host(b, [640, 400]),
    { code } = await st(A.page),
    rest = [];
  for (let i = 1; i < n; i++) rest.push(await join(b, code, i === 1 ? [430, 932] : [360, 300], {}, i === 1));
  const all = [A, ...rest],
    pages = all.map((x) => x.page);
  await A.page.waitForFunction(`window.khmerPlay.net.getState().room?.members.length === ${n}`);
  // the same steps, only quicker, on every phone
  for (const p of pages) await p.evaluate((x) => ((window as any).khmerPlay.director.speed = x), flag('--real') ? 1 : 2);
  for (const id of want) {
    const [mode, variant] = id.split(':'),
      t0 = Date.now();
    await begin(pages[0], pages.slice(1), mode, variant);
    const run = play(pages, 200000);
    if (out) {
      await pages[1].waitForFunction(`window.khmerPlay.store.getState().status === 'active'`, null, { timeout: 30000 });
      await pages[1].waitForTimeout(5000);
      await pages[1].screenshot({ path: `${out}/${mode}-${variant}-play.png` });
    }
    const s = await run,
      games = await pages[0].evaluate(() => {
        const r = (window as any).khmerPlay.net.getState().room;
        return { seats: r.games.map((g: any) => g.seats), groups: r.groups };
      }),
      seated = games.seats.flat().filter((x: number) => x >= 0).length,
      // everybody in the same match must have the same result
      ids = await Promise.all(pages.map((p) => p.evaluate(() => (window as any).khmerPlay.store.getState().cfg?.matchId))),
      level = s.every((x, i) => s.every((y, k) => ids[i] !== ids[k] || x.outcome === y.outcome));
    say(
      seated === n && level && s.every((x) => x.status === 'result' && !x.desync && x.outcome),
      `${id}: ${n} people in ${games.seats.length} match(es), ${Math.round((Date.now() - t0) / 1000)} s` +
        (games.groups.length ? `, pairs ${JSON.stringify(games.groups[0].won)}` : '') +
        (s.every((x) => x.status === 'result') ? '' : ` ${JSON.stringify(s.map((x) => [x.screen, x.status, x.tick, x.notice]))}`),
    );
    if (out) await pages[1].screenshot({ path: `${out}/${mode}-${variant}-result.png` });
    for (const p of pages) await p.evaluate(() => (window as any).khmerPlay.session.exit());
    await pages[0].waitForFunction(`window.khmerPlay.net.getState().room?.games.length === 0`, null, { timeout: 10000 });
    await pages[0].waitForTimeout(600);
  }
  if (flag('--leave')) {
    await begin(pages[0], pages.slice(1), 'leak-kanseng', 'classic');
    await pages[0].waitForFunction(`window.khmerPlay.store.getState().status === 'active'`);
    await pages[0].waitForTimeout(3000);
    await pages.at(-1)!.evaluate(() => (window as any).khmerPlay.session.exit());
    const s = await play(pages.slice(0, -1), 200000);
    say(
      s.every((x) => x.status === 'result' && !x.desync && x.outcome === s[0].outcome),
      'somebody leaves in the middle and the others finish',
    );
  }
  say(!all.some((x) => x.errors.length), `no page errors ${JSON.stringify(all.flatMap((x) => x.errors).slice(0, 3))}`);
} finally {
  await b.close();
}
process.exit(bad ? 1 : 0);
