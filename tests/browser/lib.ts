import { type Browser, type Page, chromium } from 'playwright-core';
import { MODE_IDS } from '../../src/games/core/types';
import { lesson, MODES } from '../../src/games/registry';

/** as if every tutorial had been heard, so tests begin in the game itself */
export const TAUGHT = MODE_IDS.flatMap((m) => MODES[m].variants.map((v) => lesson(m, v)));

export const BASE = process.env.BASE ?? 'http://localhost:3210';
export const launch = (): Promise<Browser> =>
  chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      '--use-angle=d3d11',
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required',
      '--mute-audio',
    ],
  });
export interface Opened {
  page: Page;
  errors: string[];
}
export async function open(
  b: Browser,
  size: [number, number] = [1440, 900],
  saved: Record<string, unknown> = {},
  o: { touch?: boolean; query?: string; reduced?: boolean } = {},
): Promise<Opened> {
  const c = await b.newContext({
      viewport: { width: size[0], height: size[1] },
      hasTouch: !!o.touch,
      reducedMotion: o.reduced ? 'reduce' : 'no-preference',
    }),
    page = await c.newPage(),
    errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript('globalThis.__name ??= (f) => f');
  await page.addInitScript(
    (v) => {
      try {
        if (!localStorage.getItem('khmer-play')) localStorage.setItem('khmer-play', v);
      } catch {
        /* storage off */
      }
    },
    JSON.stringify({ version: 2, met: true, walked: true, taught: TAUGHT, ...saved }),
  );
  await page.goto(`${BASE}/?debug${o.query ?? ''}`, { waitUntil: 'domcontentloaded' });
  return { page, errors };
}
/** Waits until the village stands, and steps past the opening menu unless a test wants to see it. */
export const ready = async (p: Page, menu = false) => {
  await p.waitForFunction(
    () =>
      (window as never as { khmerPlay?: { store: { getState(): { stage: string } } } }).khmerPlay?.store.getState().stage ===
      'ready',
    null,
    { timeout: 45000 },
  );
  if (!menu)
    await p.evaluate(() =>
      (window as never as { khmerPlay: { session: { menu?(on: boolean): void } } }).khmerPlay.session.menu?.(false),
    );
};
