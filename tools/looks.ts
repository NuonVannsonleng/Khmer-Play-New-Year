/** The same views at every quality: npx tsx tools/looks.ts outDir [WxH] [day|night] */
import { launch, open, ready } from '../tests/browser/lib';
const [out, size = '1280x720', theme = 'day', tiers = 'high,medium,low'] = process.argv.slice(2),
  b = await launch();

await Promise.all(
  tiers.split(',').map(async (q) => {
    const { page, errors } = await open(b, size.split('x').map(Number) as [number, number], { quality: q, theme });
    await ready(page);
    await page.evaluate(() => (window as any).khmerPlay.director.village.settled);
    await page.waitForTimeout(3500);
    let i = 0;
    for (const [x, z, yaw] of [
      [0, 9, 0],
      [-30, 10, 1.2],
      [30, -20, -2],
    ]) {
      await page.evaluate(
        ([x, z, yaw]) => {
          const v = (window as any).khmerPlay.director.village;
          if (x) {
            v.walker.place(x, z, yaw + Math.PI);
            v.cam.at.set(x, 1.3, z);
          }
          v.cam.yaw = yaw;
          v.cam.free = -9;
        },
        [x, z, yaw],
      );
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${out}/${theme}-${q}-${i++}.jpg`, quality: 82, type: 'jpeg' });
    }
    if (errors.length) console.log(q, [...new Set(errors)].slice(0, 4));
  }),
);
await b.close();
