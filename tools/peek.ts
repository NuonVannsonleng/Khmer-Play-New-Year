/** Frames from the live previews: npx tsx tools/peek.ts outDir mode[:variant] t1,t2 [WxH] [night] */
import { launch, open, ready } from '../tests/browser/lib';
const [out, list, times = '2,6', size = '960x540', ...flags] = process.argv.slice(2),
  b = await launch(),
  wh = size.split('x').map(Number) as [number, number];
await Promise.all(
  [0, 1, 2].map(async (w) => {
    const mine = list.split(',').filter((_, i) => i % 3 === w);
    if (!mine.length) return;
    const { page, errors } = await open(b, wh, { theme: flags.includes('night') ? 'night' : 'day' });
    await ready(page);
    for (const m of mine) {
      const [mode, variant = 'main'] = m.split(':');
      await page.evaluate(
        async ([a, v]) => {
          const k = (window as any).khmerPlay;
          k.store.setState({ overlay: { kind: 'rules', mode: a, variant: v } });
          await new Promise((r) => setTimeout(r, 300));
          await k.director.openDemo(a, v, 21);
          k.director.cut();
          document.querySelector('dialog')?.setAttribute('style', 'display:none');
          k.director.setInsets({ l: 0, r: 0, t: 0, b: 0 });
        },
        [mode, variant],
      );
      let t = 0;
      for (const s of times.split(',').map(Number)) {
        await page.waitForTimeout((s - t) * 1000);
        t = s;
        await page.evaluate(() => {
          document.querySelectorAll('nextjs-portal').forEach((e) => e.remove());
          (window as any).khmerPlay.director.setInsets({ l: 0, r: 0, t: 0, b: 0 });
        });
        await page.screenshot({ path: `${out}/${mode}${variant === 'main' ? '' : `-${variant}`}-${s}.png` });
      }
      console.log(mode, variant, 'ms', await page.evaluate(() => (window as any).khmerPlay.director.stats.ms.toFixed(1)));
    }
    if (errors.length) console.log('ERR', [...new Set(errors)].slice(0, 6).join('\n'));
  }),
);
await b.close();
