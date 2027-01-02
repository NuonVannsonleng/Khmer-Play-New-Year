/** A moment of every game at one quality: npx tsx tools/gameshots.ts outDir quality theme modes */
import { launch, open, ready } from '../tests/browser/lib';
const [out, quality, theme, modes, size = '880x500'] = process.argv.slice(2),
  b = await launch(),
  { page, errors } = await open(b, size.split('x').map(Number) as [number, number], { quality, theme });
await ready(page);
for (const m of modes.split(',')) {
  await page.evaluate(
    (m) =>
      (window as any).khmerPlay.session.start({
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
    m,
  );
  await page.waitForFunction(() => (window as any).khmerPlay.store.getState().status === 'active', null, { timeout: 30000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/g-${theme}-${quality}-${m}.jpg`, type: 'jpeg', quality: 80 });
}
console.log(quality, theme, [...new Set(errors)].slice(0, 4));
await b.close();
