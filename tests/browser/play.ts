/** Full matches through the interface. npx tsx tests/browser/play.ts solo|local [modes] [--out dir] [--speed n] [--size WxH] */
import { mkdirSync } from 'node:fs';
import type { GameModeId, VariantId } from '@/games/core/types';
import { MODES } from '@/games/registry';
import { launch, open, ready } from './lib';
import { startPilot } from './pilot';
const argv = process.argv.slice(2),
  opt = (k: string, d: string) => {
    const i = argv.indexOf(`--${k}`);
    return i < 0 ? d : argv[i + 1];
  };
const kind = argv[0],
  GAMES = [
    'chol-chhoung',
    'bos-angkunh',
    'teanh-proat',
    'leak-kanseng',
    'chab-kon-khlaeng',
    'sdaech-chong',
    'kouh-traloak',
    'lort-antaek',
  ],
  FEST = ['kham-pekuok', 'ram-kaoey', 'boum-teuk', 'pongrat', 'lout-bav', 'dandeum-sloek', 'veay-kaom'],
  ALL = [
    ...[...GAMES, ...FEST].map((g) => `${g}:classic`),
    'kouh-traloak:race',
    'kouh-traloak:claps',
    'sdaech-chong:challenges',
    ...GAMES.map((g) => `${g}:main`),
  ],
  modes = argv[1] && !argv[1].startsWith('--') ? argv[1].split(',') : ALL,
  out = opt('out', 'test-results/play'),
  speed = Number(opt('speed', '1')),
  size = opt('size', '1440x900').split('x').map(Number) as [number, number],
  party = Number(opt('party', '2'));
mkdirSync(out, { recursive: true });
const b = await launch(),
  queue = [...modes];
let bad = 0;
const log = (ok: boolean, m: string) => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${m}`);
};
async function one(id: string) {
  const [mode, variant] = id.split(':'),
    tag = `${kind}-${mode}${variant ? `-${variant}` : ''}${party > 2 ? `-${party}p` : ''}`,
    { page, errors } = await open(
      b,
      size,
      { practiced: GAMES as string[], locale: opt('locale', 'en'), theme: opt('theme', 'day') },
      { touch: size[0] < 800 },
    );
  try {
    await ready(page);
    const t0 = Date.now();
    await page.evaluate((s) => {
      (window as any).khmerPlay.director.speed = s;
    }, speed);
    // stand in the game's circle, then press the button that appears
    await page.evaluate((m) => (window as any).khmerPlay.session.goTo(m), mode);
    // the way there may cross another circle
    await page.waitForFunction((m) => (window as any).khmerPlay.store.getState().near === m, mode, { timeout: 20000 });
    await page
      .locator('.join .btn')
      .nth(kind === 'solo' ? 0 : 1)
      .click({ timeout: 20000 });
    const dlg = page.locator('dialog[open]');
    await dlg.waitFor();
    const nth = MODES[mode as GameModeId].variants.indexOf(variant as VariantId);
    if (nth > 0) await dlg.locator('input[name=variant]').nth(nth).check({ force: true });
    for (let i = 2; i < party; i++) await dlg.getByRole('button', { name: /Add a player|បន្ថែម/ }).click();
    await dlg.locator('button[type=submit]').click();
    await startPilot(page);
    await page.waitForFunction(() => (window as any).khmerPlay.director.match, null, { timeout: 20000 });
    const on = await page.evaluate(() => (window as any).khmerPlay.director.match.sim.cfg);
    if (on.mode !== mode || (variant && on.variant !== variant)) throw new Error(`opened ${on.mode}:${on.variant}`);
    let shot = 0,
      hand = 0,
      lastClock = -1,
      moved = Date.now();
    const end = Date.now() + 240000;
    for (;;) {
      const s = await page.evaluate(() => {
        const x = (window as any).khmerPlay.store.getState(),
          d = (window as any).khmerPlay.director;
        return { status: x.status, secret: x.handoff?.secret, clock: d.match?.clock ?? 0, ms: d.stats.ms };
      });
      if (s.status === 'result') break;
      if (s.clock !== lastClock || s.status !== 'active') {
        lastClock = s.clock;
        moved = Date.now();
      }
      if (Date.now() - moved > 6000) throw new Error('clock stalled while active');
      if (s.status === 'error') throw new Error('error state');
      if (Date.now() > end) throw new Error(`stuck in ${s.status}`);
      if (s.status === 'handoff') {
        if (!hand) await page.screenshot({ path: `${out}/${tag}-handoff.png` });
        hand++;
        await page.locator('[role=dialog] .btn-main').click();
      }
      if (s.clock > 5 && !shot) {
        shot = 1;
        await page.screenshot({ path: `${out}/${tag}-a.png` });
      }
      if (s.clock > 14 && shot === 1) {
        shot = 2;
        await page.screenshot({ path: `${out}/${tag}-b.png` });
      }
      await page.waitForTimeout(150);
    }
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${tag}-result.png` });
    const r = await page.evaluate(() => {
      const x = (window as any).khmerPlay.store.getState();
      return {
        s: x.outcome.scores,
        w: x.outcome.winners,
        rounds: x.rounds.length,
        earned: x.earned,
        ms: (window as any).khmerPlay.director.stats.ms,
      };
    });
    log(
      r.s.every(Number.isFinite),
      `${tag} finished in ${((Date.now() - t0) / 1000).toFixed(0)}s, ${hand} handoffs, scores ${r.s}, winners ${r.w}, rounds ${r.rounds}, badges ${r.earned}, ${r.ms.toFixed(1)}ms`,
    );
    const paid = await page.evaluate(() => {
      const K = (window as any).khmerPlay;
      return {
        n: K.store.getState().gains.reduce((t: number, g: any) => t + g.n, 0),
        purse: K.prefs.getState().purse.coins,
        seen: document.querySelector('[data-earned]')?.textContent ?? '',
      };
    });
    log(paid.n >= 10 && paid.purse >= 50 + paid.n && paid.seen.includes(`+${paid.n}`), `${tag} paid ${paid.n} coins`);
    const R = page.locator('.result-card');
    await R.locator('.btn-main').click();
    await page.waitForFunction(
      () => ['countdown', 'handoff', 'active'].includes((window as any).khmerPlay.store.getState().status),
      null,
      { timeout: 15000 },
    );
    const z = await page.evaluate(() => {
      const x = (window as any).khmerPlay.store.getState();
      return x.rounds.length === 0 && x.outcome === null;
    });
    log(z, `${tag} replay starts clean`);
    await page.evaluate(() => {
      (window as any).pilotOff = true;
    });
    if ((await page.evaluate(() => (window as any).khmerPlay.store.getState().status)) === 'handoff')
      await page.locator('[role=dialog] .btn-main').click();
    await page.keyboard.press('Escape');
    await page.locator('dialog[open]').waitFor();
    await page.locator('dialog[open] button.btn').last().click();
    await page.locator('dialog[open] .btn-main').click();
    await page.locator('.village-ui').waitFor({ timeout: 8000 });
    log(true, `${tag} pause, confirm, back in the village`);
  } catch (e) {
    log(false, `${tag} ${String(e).slice(0, 300)}`);
    await page.screenshot({ path: `${out}/${tag}-FAIL.png` }).catch(() => {});
  }
  const real = errors.filter((e) => !/favicon/.test(e));
  log(!real.length, `${tag} console ${[...new Set(real)].slice(0, 3).join(' | ').slice(0, 400)}`);
  await page.context().close();
}
await Promise.all(
  [0, 1, 2, 3].map(async () => {
    for (let q = queue.shift(); q; q = queue.shift()) await one(q);
  }),
);
await b.close();
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
