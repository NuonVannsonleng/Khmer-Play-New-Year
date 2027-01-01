import { launch, open, ready } from '../tests/browser/lib';
const out = process.argv[2],
  b = await launch();
await Promise.all(
  (
    [
      [1440, 900],
      [390, 844],
    ] as [number, number][]
  ).map(async (s) => {
    const { page, errors } = await open(b, s, {}, { touch: s[0] < 500 });
    try {
      await ready(page);
      await page.waitForTimeout(1500);
    } catch (e) {
      console.log(String(e).slice(0, 200));
    }
    await page.screenshot({ path: `${out}/hub-${s[0]}.png` });
    console.log(s, [...new Set(errors)].slice(0, 5));
  }),
);
await b.close();
