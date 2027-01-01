/** Interface states as screenshots: npx tsx tools/uishots.ts outDir */
import type { Page } from 'playwright-core';
import { launch, open, ready } from '../tests/browser/lib';
const out = process.argv[2],
  only = process.argv[3]?.split(','),
  b = await launch();
const k = 'window.khmerPlay';
const wait = (p: Page, ms: number) => p.waitForTimeout(ms);
const jobs: Record<string, { size: [number, number]; saved?: object; touch?: boolean; run(p: Page): Promise<unknown> }> = {
  'hub-desktop': {
    size: [1440, 900],
    run: async (p) => {
      await wait(p, 1200);
      await p.screenshot({ path: `${out}/hub-desktop-full.png`, fullPage: true });
    },
  },
  'hub-phone-km': {
    size: [390, 844],
    touch: true,
    saved: { locale: 'km' },
    run: async (p) => {
      await wait(p, 1200);
      await p.screenshot({ path: `${out}/hub-phone-km-full.png`, fullPage: true });
    },
  },
  'hub-night-km': { size: [1440, 900], saved: { locale: 'km', theme: 'night' }, run: (p) => wait(p, 1500) },
  'setup-km': {
    size: [390, 844],
    touch: true,
    saved: { locale: 'km' },
    run: async (p) => {
      await p.locator('main li').nth(5).locator('button.btn').nth(1).click();
      await wait(p, 400);
    },
  },
  'rules-desktop': {
    size: [1440, 900],
    run: async (p) => {
      await p.locator('header .btn').click();
      await wait(p, 2500);
    },
  },
  'rules-phone': {
    size: [390, 844],
    touch: true,
    run: async (p) => {
      await p.evaluate(`${k}.session.overlay({kind:'rules',mode:'teanh-proat',variant:'main'})`);
      await wait(p, 2500);
    },
  },
  settings: {
    size: [1440, 900],
    saved: { theme: 'night' },
    run: async (p) => {
      await p.evaluate(`${k}.session.overlay({kind:'settings'})`);
      await wait(p, 500);
    },
  },
  badges: {
    size: [390, 844],
    saved: { badges: ['firstCatch', 'onBeat'], best: { 'chol-chhoung:main:normal:std': 5 } },
    run: async (p) => {
      await p.evaluate(`${k}.session.overlay({kind:'badges'})`);
      await wait(p, 500);
    },
  },
};
const match =
  (mode: string, variant = 'main', locale = 'en', theme = 'day') =>
  async (p: Page) => {
    await p.evaluate(
      `${k}.prefs.getState().set({locale:'${locale}',theme:'${theme}'}); ${k}.session.start({mode:'${mode}',variant:'${variant}',practice:false,players:[{id:'a',displayName:'Sophea',avatar:'dara',team:0,kind:'human',ready:true},{id:'b',displayName:'Sreypov',avatar:'sreypov',team:1,kind:'bot',ready:true}]})`,
    );
    await p.waitForFunction(`${k}.store.getState().status==='active' && ${k}.store.getState().hud.enabled`, null, {
      timeout: 20000,
    });
    await wait(p, 900);
  };
for (const m of [
  'chol-chhoung',
  'bos-angkunh',
  'teanh-proat',
  'leak-kanseng',
  'chab-kon-khlaeng',
  'sdaech-chong',
  'kouh-traloak',
  'lort-antaek',
]) {
  jobs[`t-${m}`] = { size: [390, 844], touch: true, run: match(m, 'main', 'km') };
  jobs[`l-${m}`] = { size: [844, 390], touch: true, run: match(m, 'main', 'en', 'night') };
}
jobs['t-claps'] = { size: [360, 800], touch: true, run: match('kouh-traloak', 'claps') };
jobs['t-echo'] = { size: [390, 844], touch: true, run: match('sdaech-chong', 'challenges') };
const q = Object.keys(jobs).filter((n) => !only || only.some((o) => n.startsWith(o)));
await Promise.all(
  [0, 1, 2, 3].map(async () => {
    for (let n = q.shift(); n; n = q.shift()) {
      const j = jobs[n],
        { page, errors } = await open(b, j.size, { ...j.saved }, { touch: j.touch });
      try {
        await ready(page);
        await j.run(page);
        if (j.touch) await page.evaluate(`${k}.store.setState({input:'touch'})`);
        await wait(page, 120);
        await page.screenshot({ path: `${out}/${n}.png` });
      } catch (e) {
        console.log(n, String(e).slice(0, 200));
      }
      if (errors.length) console.log(n, [...new Set(errors)].slice(0, 2));
      await page.context().close();
    }
  }),
);
await b.close();
