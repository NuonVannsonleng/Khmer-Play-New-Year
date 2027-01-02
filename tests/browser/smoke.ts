/** Interface and resilience checks. npx tsx tests/browser/smoke.ts [name,name] — needs the site running on BASE. */
import type { Page } from 'playwright-core';
import { type Opened, launch, open, ready, TAUGHT } from './lib';

type Kp = { khmerPlay: any };
const only = process.argv[2]?.split(',');
const b = await launch();
let bad = 0;
const check = (ok: unknown, m: string) => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${m}`);
};
const state = (p: Page) =>
  p.evaluate(() => {
    const s = (window as unknown as Kp).khmerPlay.store.getState(),
      d = (window as unknown as Kp).khmerPlay.director;
    return {
      status: s.status as string,
      screen: s.screen as string,
      overlay: (s.overlay?.kind ?? null) as string | null,
      hidden: s.hiddenPause as boolean,
      stage: s.stage as string,
      selected: s.selected as string,
      clock: (d.match?.clock ?? 0) as number,
      scores: (s.hud?.scores ?? []) as number[],
    };
  });
const until = (p: Page, status: string, ms = 15000) =>
  p.waitForFunction((v) => (window as unknown as Kp).khmerPlay.store.getState().status === v, status, { timeout: ms });
const start = (p: Page, mode: string, kinds = ['human', 'bot'], variant = 'main') =>
  p.evaluate(
    ([m, k, v]) =>
      (window as unknown as Kp).khmerPlay.session.start({
        mode: m,
        variant: v,
        practice: false,
        players: (k as string[]).map((kind, i) => ({
          id: `p${i}`,
          displayName: `P${i + 1}`,
          avatar: ['dara', 'sreypov'][i],
          team: i,
          kind,
          ready: true,
        })),
      }),
    [mode, kinds, variant] as const,
  );

/** Overflow, small targets and a primary action above the fold. */
const audit = (p: Page) =>
  p.evaluate(() => {
    const w = document.documentElement.clientWidth,
      h = window.innerHeight,
      scope = document.querySelector('dialog[open]') ?? document,
      seen = (e: Element) => {
        const r = e.getBoundingClientRect(),
          c = getComputedStyle(e);
        return r.width > 0 && r.height > 0 && c.visibility !== 'hidden';
      };
    const small = [...scope.querySelectorAll('button, select, input:not([type=radio]):not([type=checkbox])')]
      .filter(seen)
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.height < 43.5 || r.width < 43.5;
      })
      .map(
        (e) =>
          `${(e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 20)} ${e.getBoundingClientRect().width.toFixed(0)}x${e.getBoundingClientRect().height.toFixed(0)}`,
      );
    const out = [...scope.querySelectorAll('button, h1, h2, h3, p, select, input')]
      .filter(seen)
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return !e.closest('.sr-only') && (r.right > w + 1 || r.left < -1);
      })
      .map((e) => (e.textContent ?? '').slice(0, 20));
    const main = document.querySelector('.join .btn-main')?.getBoundingClientRect();
    return {
      overflow: document.documentElement.scrollWidth - w,
      small: [...new Set(small)].slice(0, 5),
      out: out.slice(0, 4),
      fold: !!main && main.bottom <= h,
      unnamed: [...scope.querySelectorAll('button')]
        .filter(seen)
        .filter((e) => !(e.getAttribute('aria-label') || e.textContent?.trim())).length,
      lang: document.documentElement.lang,
      raw: [...document.querySelectorAll('button, p, h1, h2, h3, span')].filter(
        (e) => !e.children.length && /^[a-z]+\.[a-zA-Z]+$|\{\w+\}/.test(e.textContent ?? ''),
      ).length,
    };
  });

const jobs: Record<string, () => Promise<Opened>> = {};
for (const size of [
  [360, 800],
  [390, 844],
  [844, 390],
  [1280, 620],
  [768, 1024],
  [1440, 900],
] as [number, number][])
  jobs[`layout-${size.join('x')}`] = async () => {
    const o = await open(b, size, {}, { touch: size[0] < 1000 }),
      { page } = o;
    await ready(page);
    await page.evaluate(() => (window as unknown as Kp).khmerPlay.session.goTo('bos-angkunh'));
    await page.locator('.join').waitFor({ timeout: 20000 });
    for (const locale of ['en', 'km'])
      for (const theme of ['day', 'night']) {
        await page.evaluate(
          ([l, t]) => (window as unknown as Kp).khmerPlay.prefs.getState().set({ locale: l, theme: t }),
          [locale, theme],
        );
        await page.waitForTimeout(150);
        const tag = `${size.join('x')} ${locale} ${theme}`,
          hub = await audit(page);
        check(hub.overflow <= 0 && !hub.out.length, `${tag} hub fits ${hub.overflow} ${hub.out}`);
        check(!hub.small.length && !hub.unnamed, `${tag} hub targets ${hub.small}`);
        check(hub.fold, `${tag} primary action above the fold`);
        check(hub.lang === locale && !hub.raw, `${tag} language, raw keys ${hub.raw}`);
        for (const ov of [
          { kind: 'setup', mode: 'sdaech-chong', local: true },
          { kind: 'setup', mode: 'kouh-traloak', local: false },
          { kind: 'games', mode: 'leak-kanseng' },
          { kind: 'friend' },
          { kind: 'rules', mode: 'bos-angkunh', variant: 'main' },
          { kind: 'settings' },
          { kind: 'badges' },
          { kind: 'shop' },
        ]) {
          await page.evaluate((v) => (window as unknown as Kp).khmerPlay.session.overlay(v), ov);
          await page.locator('dialog[open]').waitFor();
          await page.waitForTimeout(60);
          const a = await audit(page);
          check(
            a.overflow <= 0 && !a.out.length && !a.small.length && !a.unnamed && !a.raw,
            `${tag} ${ov.kind} ${a.out} ${a.small} ${a.raw || ''}`,
          );
          await page.evaluate(() => (window as unknown as Kp).khmerPlay.session.overlay(null));
        }
      }
    return o;
  };
/** Reachable and big enough for a thumb: every game button, in every game, on three phone shapes. */
for (const size of [
  [360, 800],
  [390, 844],
  [844, 390],
] as [number, number][])
  jobs[`pads-${size.join('x')}`] = async () => {
    const o = await open(b, size, { locale: size[0] === 390 ? 'km' : 'en' }, { touch: true }),
      { page } = o;
    await ready(page);
    for (const [mode, variant] of [
      ['chol-chhoung', 'classic'],
      ['bos-angkunh', 'classic'],
      ['teanh-proat', 'classic'],
      ['leak-kanseng', 'classic'],
      ['chab-kon-khlaeng', 'classic'],
      ['kouh-traloak', 'race'],
      ['lort-antaek', 'classic'],
    ]) {
      await start(page, mode, ['human', 'bot'], variant);
      await until(page, 'active');
      await page.evaluate(() => (window as unknown as Kp).khmerPlay.store.setState({ input: 'touch' }));
      await page.locator('.pad').first().waitFor();
      const r = await page.evaluate(() => {
        const q = [...document.querySelectorAll<HTMLElement>('.pad')].map((e) => ({ e, r: e.getBoundingClientRect() }));
        const hit = q.filter(({ e, r }) => {
          const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return !t || !e.contains(t);
        });
        const clash = q.filter((a, i) =>
          q.some(
            (c, k) =>
              k > i &&
              a.r.left < c.r.right - 1 &&
              c.r.left < a.r.right - 1 &&
              a.r.top < c.r.bottom - 1 &&
              c.r.top < a.r.bottom - 1,
          ),
        );
        return {
          n: q.length,
          min: Math.min(...q.map((x) => Math.min(x.r.width, x.r.height))),
          off: q.filter((x) => x.r.left < 0 || x.r.right > innerWidth || x.r.bottom > innerHeight).length,
          hit: hit.length,
          clash: clash.length,
        };
      });
      check(
        r.n > 0 && r.min >= 60 && !r.off && !r.hit && !r.clash,
        `${size.join('x')} ${mode} ${variant}: ${r.n} buttons, smallest side ${r.min.toFixed(0)}px, off ${r.off}, covered ${r.hit}, overlapping ${r.clash}`,
      );
      await page.evaluate(() => (window as unknown as Kp).khmerPlay.session.exit());
      await page.locator('.village-ui').waitFor();
    }
    return o;
  };
jobs.first = async () => {
  const o = await open(b, [390, 844], { met: false, walked: false }, { touch: true }),
    { page } = o;
  await ready(page, true);
  await page.locator('[data-play]').tap();
  const d = page.locator('dialog[open]');
  await d.waitFor();
  await d.locator('input[value=vannak]').check({ force: true });
  await d.locator('.btn-main').tap();
  await page.waitForTimeout(700);
  check(
    await page.evaluate(() => (window as unknown as Kp).khmerPlay.prefs.getState().seats[0].avatar === 'vannak'),
    'first visit: picking a friend changes who you are',
  );
  const pos = () =>
      page.evaluate(() => {
        const w = (window as unknown as Kp).khmerPlay.director.village.walker;
        return { x: w.x as number, z: w.z as number };
      }),
    a = await pos(),
    cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 100, y: 560, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 100, y: 490, id: 1 }] });
  await page.waitForTimeout(900);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const z = await pos();
  check(Math.hypot(z.x - a.x, z.z - a.z) > 1, `sliding a thumb walks (${Math.hypot(z.x - a.x, z.z - a.z).toFixed(1)} m)`);
  return o;
};
/** The opening menu, the circle dance and the map point, on a desk and on both ways of holding a phone. */
const menu = async (size: [number, number], locale: string, touch: boolean) => {
  const o = await open(b, size, { locale }, { touch }),
    { page } = o,
    name = size.join('x'),
    inView = (q: string) =>
      page.evaluate((q) => {
        const e = [...document.querySelectorAll<HTMLElement>(q)].filter((x) => x.offsetParent !== null);
        return (
          e.length > 0 &&
          e.every((x) => {
            const r = x.getBoundingClientRect(),
              t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && !!t && x.contains(t);
          })
        );
      }, q),
    size0 = async (w: string) => {
      const a = await audit(page);
      check(a.overflow <= 0 && !a.small.length && !a.out.length, `${name} ${w}: fits, big targets ${JSON.stringify(a)}`);
    };
  await ready(page, true);
  await page.evaluate(() => (window as unknown as Kp).khmerPlay.director.village.settled);
  await page.waitForTimeout(600);
  check((await page.locator('.village-ui').count()) === 0 && (await inView('.menu button')), `${name}: opens with the menu`);
  await size0('menu');
  const list = page.locator('.menu-list button');
  await list.nth(2).click();
  await page.locator('dialog[open] input[value=rith]').check({ force: true });
  await page.locator('dialog[open] .btn-main').click();
  await page.waitForTimeout(500);
  check((await list.nth(2).locator('img').getAttribute('src'))?.includes('rith'), `${name}: character chosen from the menu`);
  await list.nth(3).click();
  check((await state(page)).overlay === 'shop', `${name}: the shop opens from the menu`);
  await page.locator('[data-good="hat-palm"]').click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check((await page.locator('.menu').count()) === 1, `${name}: closing the shop goes back to the menu`);
  await list.nth(4).click();
  check((await state(page)).overlay === 'settings', `${name}: settings open from the menu`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check(
    await page.evaluate(() => (window as unknown as Kp).khmerPlay.director.village.romvong.on),
    `${name}: you dance behind the menu`,
  );
  await page.locator('[data-play]').click();
  await page.locator('.village-ui').waitFor();
  await page.waitForTimeout(500);
  check(
    await page.evaluate(() => {
      const v = (window as unknown as Kp).khmerPlay.director.village;
      return !v.romvong.on && Math.hypot(v.walker.x, v.walker.z - 10.5) < 0.3;
    }),
    `${name}: Play puts you in front of the table`,
  );
  const dance = page.locator('.home-btns [data-act]');
  await dance.click();
  await page.waitForTimeout(1600);
  const at = () =>
      page.evaluate(() => {
        const v = (window as unknown as Kp).khmerPlay.director.village;
        return {
          on: v.romvong.on as boolean,
          x: v.walker.x as number,
          z: v.walker.z as number,
          npcs: v.romvong.npcs.length as number,
        };
      }),
    p = await at();
  await page.waitForTimeout(2300);
  const q = await at();
  check(
    p.on && p.npcs === 7 && Math.hypot(p.x - q.x, p.z - q.z) > 0.5 && Math.abs(Math.hypot(q.x, q.z - 5.6) - 2.75) < 0.1,
    `${name}: joined the circle and went ${Math.hypot(p.x - q.x, p.z - q.z).toFixed(1)} m round`,
  );
  await dance.click();
  await page.waitForTimeout(300);
  check(!(await at()).on, `${name}: the button ends the dance`);
  await page.locator('.village-side .tool-wide').first().click();
  await page.locator('.games-list button').nth(9).click();
  await page.locator('.games-detail .btn-main').click();
  await page.waitForTimeout(700);
  check(
    (await inView('.way button')) && (await inView('.village-side button')),
    `${name}: the map point card covers no buttons and none cover it`,
  );
  await size0('map point');
  const far = await page.evaluate(() => (window as unknown as Kp).khmerPlay.director.village.bearing().left as number);
  check(far > 20, `${name}: ${far.toFixed(0)} m to walk`);
  await page.locator('.village-ui header button, .village-ui button').first().click();
  await page.locator('.menu').waitFor();
  check((await page.locator('.way').count()) === 0, `${name}: the logo brings the menu back`);
  return o;
};
jobs.menuDesk = () => menu([1280, 800], 'en', false);
jobs.menuPhone = () => menu([390, 844], 'km', true);
jobs.menuSmall = () => menu([360, 640], 'km', true);
jobs.menuSide = () => menu([667, 375], 'km', true);
/** Walk to the stall, try something, buy it, find it again after a reload, and put bought furniture in the house. */
const shop = async (size: [number, number], locale: string, touch: boolean) => {
  const o = await open(
      b,
      size,
      { locale, done: ['lout-bav', 'pongrat'], purse: { coins: 260, owned: [], wear: [], paid: [] } },
      { touch },
    ),
    { page } = o,
    tag = `shop ${size.join('x')}`,
    worn = () => page.evaluate(() => [...(window as any).khmerPlay.director.village.player.worn.keys()].join() as string),
    purse = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem('khmer-play')!).purse as { coins: number; owned: string[] }),
    look = async (t: string) => {
      const a = await audit(page);
      check(
        a.overflow <= 0 && !a.out.length && !a.small.length && !a.unnamed && !a.raw,
        `${tag} ${t} ${a.out} ${a.small} ${a.raw || ''}`,
      );
    };
  await ready(page);
  await page.evaluate(() => {
    const v = (window as any).khmerPlay.director.village;
    v.walker.place(6.9, -2.2, 2.4);
  });
  await page.locator('[data-act]').waitFor({ timeout: 8000 });
  await look('at the stall');
  if (touch) await page.click('[data-act]');
  else await page.keyboard.press('KeyE');
  await page.locator('dialog[open] .shop-foot').waitFor();
  check(await page.locator('[data-buy]').isDisabled(), `${tag} nothing chosen, nothing to buy`);
  await page.click('[data-good="hat-lotus"]');
  check((await worn()) === 'hat-lotus', `${tag} trying it on shows it`);
  check(
    await page.evaluate(() => {
      const r = document.querySelector('[data-buy]')!.getBoundingClientRect();
      return r.bottom <= innerHeight && r.height >= 48;
    }),
    `${tag} the buy button is on screen`,
  );
  await look('trying');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check((await worn()) === '' && (await purse()).coins === 260, `${tag} trying costs nothing and is not kept`);
  await page.click('[data-purse]');
  await page.click('[data-good="hat-lotus"]');
  await page.click('[data-buy]');
  check((await purse()).coins === 110 && (await worn()) === 'hat-lotus', `${tag} buying takes the price`);
  await page.click('[data-good="hat-gold"]');
  check(await page.locator('[data-buy]').isDisabled(), `${tag} too dear cannot be bought`);
  await page.locator('.shop-tab').nth(4).click();
  await page.click('[data-good="home-lantern"]');
  await page.click('[data-buy]');
  check((await purse()).coins === 10 && (await worn()) === 'hat-lotus', `${tag} furniture is not worn`);
  await look('bought');
  await page.reload();
  await ready(page);
  check((await worn()) === 'hat-lotus' && (await purse()).owned.length === 2, `${tag} everything is still there after a reload`);
  // upstairs in the house
  await page.evaluate(() => {
    const v = (window as any).khmerPlay.director.village;
    v.walker.place(34.6, -20.6, Math.PI, 2.3);
    v.home.arrange(true);
  });
  const up = await page.evaluate(() => (window as any).khmerPlay.director.village.walker.y as number);
  if (up > 1) {
    await page.locator('.shelf-item').last().waitFor();
    check((await page.locator('.shelf-item').count()) === 11, `${tag} the shelf has the lantern too`);
  } else check(false, `${tag} could not stand upstairs`);
  await page.click('[data-purse]');
  await page.click('[data-good="hat-lotus"]');
  await page.click('[data-buy]');
  check((await worn()) === '', `${tag} it can be taken off`);
  return o;
};
jobs.shopDesk = () => shop([1280, 800], 'en', false);
jobs.shopPhone = () => shop([390, 844], 'km', true);
jobs.shopSmall = () => shop([360, 640], 'km', true);
jobs.shopSide = () => shop([667, 375], 'en', true);
jobs.keyboard = async () => {
  const o = await open(b),
    { page } = o;
  await ready(page);
  const at = () =>
      page.evaluate(() => {
        const w = (window as unknown as Kp).khmerPlay.director.village.walker;
        return { x: w.x as number, z: w.z as number };
      }),
    a = await at();
  await page.keyboard.down('KeyW');
  // the first frames after loading can hitch, so wait for the steps rather than for a fixed time
  let z = a;
  for (let i = 0; i < 30 && Math.hypot(z.x - a.x, z.z - a.z) < 1; i++) {
    await page.waitForTimeout(100);
    z = await at();
  }
  await page.keyboard.up('KeyW');
  check(Math.hypot(z.x - a.x, z.z - a.z) > 0.8, 'W walks forward');
  await page.locator('.village-side button').first().focus();
  await page.keyboard.press('Enter');
  await page.locator('dialog[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check((await page.locator('dialog[open]').count()) === 0, 'Escape closes the list of games');
  check(
    await page.evaluate(() => !!document.activeElement?.closest('.village-side')),
    'focus returns to the button that opened it',
  );
  await page.evaluate(() => (window as unknown as Kp).khmerPlay.session.goTo('leak-kanseng'));
  await page.locator('.join').waitFor({ timeout: 20000 });
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await page.keyboard.press('KeyE');
  await page.locator('dialog[open] button[type=submit]').waitFor();
  check((await state(page)).selected === 'leak-kanseng', 'walking up to a game and pressing E opens that game');
  await page.keyboard.press('Escape');
  await page.evaluate(() => (window as unknown as Kp).khmerPlay.prefs.getState().set({ theme: 'night', locale: 'km' }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready(page);
  check(
    await page.evaluate(() => document.documentElement.lang === 'km' && document.documentElement.dataset.theme === 'night'),
    'language and theme survive a reload',
  );
  return o;
};
jobs.sound = async () => {
  const o = await open(b),
    { page } = o;
  await ready(page);
  await page.mouse.click(700, 500);
  await page.waitForTimeout(500);
  const live = () =>
    page.evaluate(async () => {
      const a = (window as any).khmerPlay.audio,
        n = a.ctx.createAnalyser(),
        d = new Float32Array(2048);
      a.master.connect(n);
      let peak = 0;
      for (let i = 0; i < 24; i++) {
        await new Promise((r) => setTimeout(r, 30));
        n.getFloatTimeDomainData(d);
        for (const v of d) peak = Math.max(peak, Math.abs(v));
      }
      a.master.disconnect(n);
      return peak;
    });
  check((await live()) > 0.0005, 'the village can be heard');
  const set = (v: object) => page.evaluate((x) => (window as unknown as Kp).khmerPlay.prefs.getState().set(x), v);
  await set({ levels: { effects: 1, ambience: 0, voice: 1 } });
  await page.waitForTimeout(1100);
  check((await live()) < 0.0005, 'village sounds turned down to nothing are silent');
  await page.evaluate(() => (window as any).khmerPlay.audio.drum({}));
  check((await live()) > 0.02, 'game sounds still play on their own channel');
  await set({ sound: false });
  await page.waitForTimeout(200);
  await page.evaluate(() => (window as any).khmerPlay.audio.drum({}));
  check((await live()) < 0.002, 'mute silences everything');
  return o;
};
jobs.interrupt = async () => {
  const o = await open(b),
    { page } = o;
  await ready(page);
  await start(page, 'teanh-proat');
  await until(page, 'active');
  await page.locator('button[aria-label*="ound"]').first().click();
  check(await page.evaluate(() => !(window as unknown as Kp).khmerPlay.prefs.getState().sound), 'sound can be muted mid-round');
  check((await state(page)).status === 'active', 'muting does not stop play');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const a = await state(page);
  check(a.status === 'paused' && a.hidden, 'a hidden tab pauses');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(700);
  const c = await state(page);
  check(c.status === 'paused' && c.clock === a.clock, 'returning waits for a deliberate resume, with time frozen');
  await page.locator('dialog[open] .btn-main').click();
  check((await state(page)).status === 'countdown', 'resume counts in');
  await until(page, 'active');
  await page.keyboard.press('Escape');
  check((await state(page)).status === 'paused', 'Escape pauses');
  await page.locator('dialog[open] button', { hasText: /How to play/ }).click();
  await page.waitForTimeout(900);
  const d = await state(page);
  check(d.overlay === 'rules', 'rules open from the pause menu');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const e = await state(page);
  check(e.status === 'paused' && e.clock === d.clock, 'rules never advance the match');
  return o;
};
jobs.storage = async () => {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } }),
    page = await c.newPage(),
    errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('blocked');
      },
    }),
  );
  await page.goto(`${process.env.BASE ?? 'http://localhost:3210'}/?debug`);
  await ready(page);
  await page.evaluate(() => (window as unknown as Kp).khmerPlay.prefs.getState().set({ locale: 'km' }));
  await start(page, 'bos-angkunh');
  await until(page, 'active');
  check(
    await page.evaluate(() => !(window as unknown as Kp).khmerPlay.prefs.getState().persistent),
    'blocked storage: still plays, and knows it cannot save',
  );
  return { page, errors };
};
jobs.junk = async () => {
  const o = await open(b, [1440, 900]),
    { page } = o;
  await page.evaluate(() => localStorage.setItem('khmer-play', '{"version":1,"best":{"x":'));
  await page.reload();
  await ready(page);
  check((await state(page)).stage === 'ready', 'damaged save: loads with defaults');
  return o;
};
jobs.audio = async () => {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } }),
    page = await c.newPage(),
    errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() => {
    (window as any).AudioContext = class {
      constructor() {
        throw new Error('no audio');
      }
    };
    (window as any).webkitAudioContext = undefined;
  });
  await page.goto(`${process.env.BASE ?? 'http://localhost:3210'}/?debug`);
  await ready(page);
  await start(page, 'kouh-traloak');
  await until(page, 'active');
  const x = await state(page);
  await page.waitForTimeout(1200);
  check((await state(page)).clock > x.clock + 0.8, 'no audio device: the rhythm game still runs');
  return { page, errors };
};
jobs.teach = async () => {
  // a new player, through the real buttons
  const o = await open(b, [440, 956], { taught: [], walked: true }, { touch: true }),
    { page } = o,
    teach = page.locator('dialog.teach'),
    ask = async (mode: string) => {
      await page.evaluate((m) => (window as any).khmerPlay.session.overlay({ kind: 'setup', mode: m, local: false }), mode);
      await page.locator('dialog[open] button[type=submit]').click();
    };
  await ready(page);
  await ask('chol-chhoung');
  await teach.waitFor();
  check((await state(page)).screen === 'hub', 'tutorial: opens by itself before the first match');
  await page.waitForFunction(() => (window as any).khmerPlay.store.getState().previewing === 'chol-chhoung');
  check(true, 'tutorial: the game is shown behind it');
  await page.keyboard.press('Escape');
  await teach.waitFor({ state: 'detached' });
  check(
    (await state(page)).screen === 'hub' &&
      !(await page.evaluate(() => (window as any).khmerPlay.prefs.getState().taught.length)),
    'tutorial: closing it goes back to the village and it will be offered again',
  );
  await ask('chol-chhoung');
  const line = page.locator('.teach-line'),
    heard = [await line.textContent()];
  // left alone, it goes through every line and then waits
  for (const end = Date.now() + 40000; Date.now() < end && !(await page.locator('[data-start]').count());) {
    const x = await line.textContent();
    if (x !== heard.at(-1)) heard.push(x);
    await page.waitForTimeout(150);
  }
  check(new Set(heard).size >= 3, `tutorial: says every rule without being touched (${new Set(heard).size})`);
  await page.locator('[data-start]').click();
  await until(page, 'active');
  check((await state(page)).screen === 'match', 'tutorial: then the match begins');
  await page.evaluate(() => (window as any).khmerPlay.session.exit?.());
  await page.reload();
  await ready(page);
  await ask('chol-chhoung');
  await until(page, 'countdown');
  check(!(await teach.count()), 'tutorial: does not come back once seen');
  return o;
};
/** Every tutorial on the smallest screens: it speaks, everything can be reached, and it ends on the start button. */
for (const [n, size] of [
  ['tall', [360, 640]],
  ['wide', [667, 375]],
] as const)
  jobs[`tutorials-${n}`] = async () => {
    const o = await open(b, [...size] as [number, number], { taught: [], locale: n === 'tall' ? 'km' : 'en' }, { touch: true }),
      { page } = o,
      voices = new Set<string>(),
      bad: string[] = [];
    page.on('response', (r) => {
      const f = /voice\/(rule-[\w-]+)\.mp3/.exec(r.url());
      if (f && r.ok()) voices.add(f[1]);
    });
    await ready(page);
    await page.mouse.click(size[0] / 2, size[1] / 2);
    for (const id of TAUGHT) {
      await page.evaluate((id) => {
        const [m, v] = id.split(':'),
          s = (window as any).khmerPlay.session;
        s.overlay(null);
        s.teach(m, v, () => {});
      }, id);
      const d = page.locator('dialog.teach');
      await d.waitFor();
      // the card slides in
      await page
        .waitForFunction(() => document.querySelector('.teach-card')!.getBoundingClientRect().bottom <= innerHeight + 1, null, {
          timeout: 3000,
        })
        .catch(() => {});
      for (let i = 0; i < 4; i++) {
        const over = await d.evaluate((e) => {
          const c = e.querySelector('.teach-card')!,
            r = c.getBoundingClientRect();
          if (c.scrollWidth > c.clientWidth + 1) return 'wide';
          if (r.bottom > innerHeight + 1) return 'low';
          return c.scrollHeight > c.clientHeight + 1 ? `tall by ${c.scrollHeight - c.clientHeight}` : '';
        });
        if (over) bad.push(`${id} ${i} ${over}`);
        await page.waitForTimeout(120);
        if (i < 3) await d.locator('.lesson-btn').last().click();
      }
      if (!(await d.locator('[data-start]').count())) bad.push(`${id} never ends`);
    }
    check(
      !bad.length,
      `tutorials ${n}: all ${TAUGHT.length} fit the screen and end on the start button ${bad.slice(0, 30).join(', ')}`,
    );
    check(voices.size === 75, `tutorials ${n}: every spoken rule was loaded (${voices.size})`);
    return o;
  };
jobs.webgl = async () => {
  const o = await open(b, [390, 844], { locale: 'km' }, { query: '&nowebgl' }),
    { page } = o;
  await page.locator('.stage button').first().waitFor({ timeout: 15000 });
  check(
    /[\u1780-\u17ff]/.test((await page.locator('.stage').textContent()) ?? ''),
    'no WebGL: explained in Khmer with a way to retry',
  );
  await page.locator('[data-play]').click();
  await page.locator('.village-side .tool-wide').first().click();
  await page.locator('dialog[open]').waitFor();
  await page.locator('.games-detail .btn-line').first().click();
  await page.waitForTimeout(300);
  check(((await page.locator('dialog[open]').textContent()) ?? '').length > 200, 'no WebGL: the rules are still readable');
  const two = await open(b),
    q = two.page;
  await ready(q);
  await start(q, 'chol-chhoung');
  await until(q, 'active');
  await q.evaluate(() => {
    const g = (window as unknown as Kp).khmerPlay.gl,
      x = g.getContext().getExtension('WEBGL_lose_context');
    (window as any).__lose = x;
    x.loseContext();
  });
  await q.waitForTimeout(400);
  const lost = await state(q);
  check(
    lost.stage === 'lost' && lost.status === 'paused',
    `lost graphics context pauses and says so (${lost.stage}, ${lost.status})`,
  );
  await q.evaluate(() => (window as any).__lose.restoreContext());
  await q.waitForFunction(() => (window as unknown as Kp).khmerPlay.store.getState().stage === 'ready', null, { timeout: 15000 });
  await q.locator('dialog[open] .btn-main').click();
  await until(q, 'active');
  await q.waitForTimeout(500);
  await q.screenshot({ path: `${process.env.OUT ?? '.next'}/restored.png` });
  check(true, 'restored context resumes the same match');
  o.errors.push(...two.errors.filter((e) => !/context lost/i.test(e)));
  await q.context().close();
  return o;
};
jobs.leaks = async () => {
  const o = await open(b, [1000, 700], { quality: 'high' }),
    { page } = o;
  await ready(page);
  const lap = async () => {
    for (const m of [
      'bos-angkunh',
      'teanh-proat',
      'leak-kanseng',
      'chab-kon-khlaeng',
      'sdaech-chong',
      'kouh-traloak',
      'lort-antaek',
      'kham-pekuok',
      'ram-kaoey',
      'boum-teuk',
      'pongrat',
      'lout-bav',
      'dandeum-sloek',
      'veay-kaom',
      'chol-chhoung',
    ])
      // wait until it has been drawn: parts that games share are only counted then
      await page.evaluate(async (x) => {
        await (window as unknown as Kp).khmerPlay.session.preview(x);
        for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
      }, m);
    for (const m of ['bos-angkunh', 'sdaech-chong', 'chol-chhoung']) {
      await start(page, m);
      await page.waitForTimeout(250);
      await page.evaluate(() => (window as unknown as Kp).khmerPlay.session.exit());
    }
    await page.evaluate(() => (window as unknown as Kp).khmerPlay.session.preview('chol-chhoung'));
    await page.waitForTimeout(700);
    return page.evaluate(() => {
      const i = (window as unknown as Kp).khmerPlay.gl.info;
      return {
        g: i.memory.geometries,
        t: i.memory.textures,
        p: i.programs.length,
        c: document.querySelectorAll('canvas').length,
        calls: i.render.calls,
        tris: i.render.triangles,
      };
    });
  };
  // the dancers and passers-by come into view by chance: draw each of their bodies once before counting
  await page.evaluate(async () => {
    const k = (window as unknown as Kp).khmerPlay,
      eye = k.director.world.eye,
      { sees, from } = eye;
    await k.director.village.settled;
    eye.sees = () => true;
    for (const d of [1, 12, 30]) {
      eye.from = () => d;
      for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r));
    }
    Object.assign(eye, { sees, from });
  });
  await lap();
  const a = await lap();
  await lap();
  const z = await lap();
  check(
    z.g <= a.g + 2 && z.t <= a.t + 2 && z.p <= a.p + 1 && z.c === 1,
    `33 more scene changes leave nothing behind ${JSON.stringify(a)} ${JSON.stringify(z)}`,
  );
  await Promise.all([
    start(page, 'leak-kanseng'),
    page.evaluate(() => (window as unknown as Kp).khmerPlay.session.exit()),
    start(page, 'lort-antaek'),
  ]);
  await until(page, 'active');
  check(
    await page.evaluate(() => (window as unknown as Kp).khmerPlay.director.match.cfg.mode === 'lort-antaek'),
    'racing starts: only the last one opens',
  );
  return o;
};
jobs.reduced = async () => {
  const o = await open(b, [1440, 900], {}, { reduced: true }),
    { page } = o;
  await ready(page);
  check(
    await page.evaluate(() => document.documentElement.dataset.motion === 'less'),
    'reduced motion is picked up from the device',
  );
  await start(page, 'lort-antaek');
  await until(page, 'active');
  await page.keyboard.press('Space');
  await page.waitForTimeout(600);
  check((await state(page)).clock > 0.3, 'reduced motion: the game itself still moves');
  return o;
};
jobs.touch = async () => {
  const o = await open(b, [844, 390], {}, { touch: true }),
    { page } = o,
    cdp = await page.context().newCDPSession(page);
  await ready(page);
  await start(page, 'chab-kon-khlaeng');
  await until(page, 'active');
  await page.waitForFunction(() => (window as unknown as Kp).khmerPlay.director.match.sim.snapshot().phase === 'play');
  const st = (await page.locator('[data-stick]').boundingBox())!,
    bl = (await page.locator('.pad-main').boundingBox())!,
    one = { x: st.x + st.width / 2, y: st.y + st.height / 2, id: 1 },
    two = { x: bl.x + 30, y: bl.y + 30, id: 2 };
  const hen = () =>
    page.evaluate(() => {
      const s = (window as unknown as Kp).khmerPlay.director.match.sim.snapshot();
      return { x: s.hen.x as number, v: Math.hypot(s.hen.vx, s.hen.vz) as number, block: s.blockT as number };
    });
  const from = await hen();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [one] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...one, x: one.x + 60 }] });
  await page.waitForTimeout(350);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...one, x: one.x + 60 }, two] });
  await page.waitForTimeout(120);
  const mid = await hen();
  check(
    Math.abs(mid.x - from.x) > 0.3 && mid.block >= 0,
    `two thumbs: move and block together (${(mid.x - from.x).toFixed(2)} m)`,
  );
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await page.waitForTimeout(500);
  check((await hen()).v < 0.1, 'a cancelled touch lets go of the stick');
  return o;
};
jobs.drag = async () => {
  const o = await open(b, [390, 844], {}, { touch: true }),
    { page } = o,
    cdp = await page.context().newCDPSession(page);
  await ready(page);
  await start(page, 'chol-chhoung');
  await until(page, 'active');
  const snap = () =>
    page.evaluate(() => {
      const s = (window as unknown as Kp).khmerPlay.director.match.sim.snapshot();
      return { phase: s.phase as string, power: s.aim.power as number, z: s.aim.z as number };
    });
  await page.waitForFunction(() => {
    const s = (window as unknown as Kp).khmerPlay.director.match.sim;
    return s.snapshot().phase === 'aim' && s.hud.enabled;
  });
  await page.waitForTimeout(250);
  const at = (x: number, y: number) => [{ x, y, id: 1 }];
  const pull = async (dx: number, dy: number) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(200, 420) });
    for (let i = 1; i <= 5; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(200 + (dx * i) / 5, 420 + (dy * i) / 5) });
      await page.waitForTimeout(25);
    }
  };
  await pull(-90, 60);
  const held = await snap();
  check(held.power > 0.1, `dragging back on the court loads the throw (${held.power.toFixed(2)})`);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(201, 421) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(80);
  const back = await snap();
  check(back.phase === 'aim' && back.power < 0.05, 'dragging back to the start cancels');
  await pull(-90, 60);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(150);
  check((await snap()).phase !== 'aim', 'letting go throws');
  return o;
};

const queue = Object.keys(jobs).filter((n) => !only || only.some((x) => n.startsWith(x)));
await Promise.all(
  [0, 1, 2, 3].map(async () => {
    for (let n = queue.shift(); n; n = queue.shift()) {
      try {
        const o = await jobs[n](),
          real = [...new Set(o.errors)].filter((e) => !/favicon/.test(e));
        check(!real.length, `${n}: console clean ${real.slice(0, 2).join(' | ').slice(0, 300)}`);
        await o.page.context().close();
      } catch (e) {
        check(false, `${n}: ${String(e).slice(0, 300)}`);
      }
    }
  }),
);
await b.close();
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
