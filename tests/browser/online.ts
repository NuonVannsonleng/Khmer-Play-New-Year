import type { Browser, Page } from 'playwright-core';
import { launch, open, ready } from './lib';
import { startPilot } from './pilot';

/* Two or more separate browsers in one online room. Usage: tsx tests/browser/online.ts [mode:variant ...] */
const K = 'window.khmerPlay';
export const st = (p: Page) =>
  p.evaluate(() => {
    const k = (window as any).khmerPlay,
      s = k.store.getState(),
      n = k.net.getState(),
      m = k.director.match;
    return {
      screen: s.screen,
      status: s.status,
      me: s.me,
      waiting: s.waiting,
      net: n.status,
      code: n.code,
      people: n.room?.members.length ?? 0,
      tick: m?.sim.tick ?? -1,
      desync: m?.net?.desync ?? false,
      delay: m?.net?.delay ?? 0,
      outcome: s.outcome && JSON.stringify([s.outcome.scores, s.outcome.winners, s.outcome.stats]),
      notice: n.notice?.k ?? null,
    };
  });
const until = (p: Page, js: string, ms = 20000) => p.waitForFunction(js, null, { timeout: ms, polling: 100 });
export async function host(b: Browser, size: [number, number], saved = {}, touch = false) {
  const o = await open(b, size, saved, { touch });
  await ready(o.page);
  await o.page.click('[data-room]');
  await o.page.click('dialog .btn-main');
  await until(o.page, `${K}.net.getState().status === 'in'`);
  return o;
}
export async function join(b: Browser, code: string, size: [number, number], saved = {}, touch = false) {
  const o = await open(b, size, saved, { touch, query: `#room=${code}` });
  await ready(o.page);
  await o.page.click('dialog .btn-main');
  await until(o.page, `${K}.net.getState().status === 'in'`);
  return o;
}
/** One person walks to the game and asks, the others say yes. */
export async function begin(a: Page, others: Page[], mode: string, variant: string) {
  await a.evaluate(`${K}.session.goTo('${mode}')`);
  await until(a, `${K}.store.getState().near === '${mode}'`);
  await a.click('.join .btn-main');
  await a.evaluate(
    ([v]) => {
      const r = [...document.querySelectorAll<HTMLInputElement>('input[name=variant]')],
        vs = (window as any).__variants as string[] | undefined;
      void vs;
      r[Number(v)]?.click();
    },
    [String(ORDER[mode]?.indexOf(variant) ?? 0)],
  );
  await a.click('dialog button[type=submit]');
  for (const o of others) {
    await o.waitForSelector('[data-yes]', { timeout: 10000 });
    await o.click('[data-yes]');
  }
  // somebody else in the room has not answered: do not wait for them
  if (Number(await a.evaluate(`${K}.net.getState().room?.members.length ?? 0`)) > others.length + 1)
    await a.click('.net-card [data-start]');
  for (const p of [a, ...others])
    await until(p, `${K}.store.getState().status !== 'idle' && ${K}.store.getState().screen === 'match'`);
}
const ORDER: Record<string, string[]> = {
  'sdaech-chong': ['classic', 'main', 'challenges'],
  'kouh-traloak': ['classic', 'race', 'claps', 'main'],
};
for (const m of ['chol-chhoung', 'bos-angkunh', 'teanh-proat', 'leak-kanseng', 'chab-kon-khlaeng', 'lort-antaek'])
  ORDER[m] = ['classic', 'main'];
for (const m of ['kham-pekuok', 'ram-kaoey', 'boum-teuk', 'pongrat', 'lout-bav', 'dandeum-sloek', 'veay-kaom'])
  ORDER[m] = ['classic'];
/** Scripted players on every phone. They also press "I'm ready" on their own turn. */
export async function play(ps: Page[], limit = 240000) {
  for (const p of ps) {
    await startPilot(p);
    await p.evaluate(() => {
      const w = window as any;
      w.__ready ??= setInterval(() => {
        if (w.khmerPlay.store.getState().status === 'handoff')
          document.querySelector<HTMLButtonElement>('[aria-labelledby=hand-title] .btn-main')?.click();
      }, 300);
    });
  }
  const t0 = Date.now();
  while (Date.now() - t0 < limit) {
    const s = await Promise.all(ps.map(st));
    if (s.every((x) => x.status === 'result')) return s;
    if (s.some((x) => x.screen === 'hub')) return s;
    await new Promise((r) => setTimeout(r, 400));
  }
  return Promise.all(ps.map(st));
}
export const same = (s: Awaited<ReturnType<typeof play>>) =>
  s.every((x) => x.status === 'result' && !x.desync && x.outcome !== null && x.outcome === s[0].outcome);

/** Both friends are new to the game: each hears the tutorial, and the match starts when both are done. */
export async function taught(b: Browser) {
  const A = await host(b, [1280, 800], { taught: [] }),
    B = await join(b, (await st(A.page)).code, [440, 956], { taught: [], locale: 'km' }, true);
  await A.page.evaluate(`${K}.session.goTo('chol-chhoung')`);
  await until(A.page, `${K}.store.getState().near === 'chol-chhoung'`);
  await A.page.click('.join .btn-main');
  await A.page.click('dialog button[type=submit]');
  await A.page.click('dialog.teach [data-skip]');
  await B.page.click('[data-yes]');
  await B.page.waitForSelector('dialog.teach');
  const before = await st(A.page);
  await B.page.click('dialog.teach [data-skip]');
  for (const p of [A.page, B.page]) await until(p, `${K}.store.getState().screen === 'match'`);
  const ok = before.screen === 'hub' && ![...A.errors, ...B.errors].length;
  await A.page.context().close();
  await B.page.context().close();
  return ok;
}
if (process.argv[1]?.endsWith('online.ts')) {
  if (process.argv[2] === 'taught') {
    const b = await launch(),
      ok = await taught(b);
    console.log(ok ? 'ok  ' : 'FAIL', 'two new friends each get the tutorial, then play together');
    await b.close();
    process.exit(ok ? 0 : 1);
  }
  const want = process.argv.slice(2),
    b = await launch();
  let bad = 0;
  try {
    const A = await host(b, [1280, 800], {
        seats: [
          { name: 'Sok', avatar: 'dara' },
          { name: '', avatar: 'sreypov' },
        ],
      }),
      code = (await st(A.page)).code,
      B = await join(
        b,
        code,
        [390, 844],
        {
          locale: 'km',
          seats: [
            { name: '', avatar: 'dara' },
            { name: '', avatar: 'rith' },
          ],
        },
        true,
      );
    console.log('room', code, await st(A.page).then((s) => s.people), 'people');
    for (const w of want.length ? want : ['teanh-proat:classic']) {
      const [m, v] = w.split(':'),
        t = Date.now();
      try {
        await begin(A.page, [B.page], m, v);
        const s = await play([A.page, B.page]);
        const ok = same(s);
        if (!ok) bad++;
        console.log(
          ok ? 'ok  ' : 'FAIL',
          w,
          `${((Date.now() - t) / 1000).toFixed(0)}s delay ${(s[0].delay * 1000).toFixed(1)}ms`,
          ok ? s[0].outcome!.slice(0, 40) : JSON.stringify(s),
        );
      } catch (e) {
        bad++;
        console.log('FAIL', w, String(e).split('\n')[0], JSON.stringify(await st(A.page)), JSON.stringify(await st(B.page)));
      }
      await A.page.evaluate(`${K}.store.getState().screen === 'match' && ${K}.session.exit()`);
      await until(B.page, `${K}.store.getState().screen === 'hub'`);
      await new Promise((r) => setTimeout(r, 400));
    }
    const e = [...A.errors, ...B.errors];
    if (e.length) {
      bad++;
      console.log('page errors', e.slice(0, 5));
    }
  } finally {
    await b.close();
  }
  process.exit(bad ? 1 : 0);
}
