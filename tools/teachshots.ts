/** Pictures of the tutorial: npx tsx tools/teachshots.ts outDir */
import { launch, open, ready } from '../tests/browser/lib';
const out = process.argv[2],
  b = await launch();

await Promise.all(
  (
    [
      ['laptop', [1440, 900], 'en', 'kham-pekuok', false],
      ['phone', [440, 956], 'km', 'chol-chhoung', true],
      ['side', [844, 390], 'en', 'veay-kaom', true],
    ] as [string, [number, number], string, string, boolean][]
  ).map(async ([n, size, locale, mode, touch]) => {
    const { page, errors } = await open(b, size, { locale, taught: [] }, { touch });
    await ready(page);
    await page.evaluate(
      (m) =>
        (window as any).khmerPlay.session.teach(
          m,
          'classic',
          () =>
            void (window as any).khmerPlay.session.start({
              mode: m,
              variant: 'classic',
              practice: false,
              players: ['dara', 'sreypov'].map((a, i) => ({
                id: a,
                displayName: a,
                avatar: a,
                team: i,
                kind: i ? 'bot' : 'human',
                ready: true,
              })),
            }),
        ),
      mode,
    );
    await page.waitForSelector('dialog.teach');
    await page.waitForTimeout(3500);
    await page.screenshot({ path: `${out}/teach-${n}.png` });
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('dialog.teach button')]
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.width < 44 || r.height < 44 || r.right > innerWidth || r.bottom > innerHeight)
        .map((r) => `${r.width}x${r.height}@${r.x},${r.y}`),
    );
    await page.click('[data-skip]');
    await page.waitForFunction(() => (window as any).khmerPlay.store.getState().screen === 'match', null, { timeout: 15000 });
    console.log(n, 'started after the tutorial', { small, errors: [...new Set(errors)].slice(0, 4) });
  }),
);
await b.close();
