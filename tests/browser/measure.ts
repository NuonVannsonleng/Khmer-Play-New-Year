/** Payload and frame times on the machine that runs it. BASE=… npx tsx tests/browser/measure.ts */
import { launch, open, ready } from './lib';
import { startPilot } from './pilot';

const b = await launch();
type Kp = { khmerPlay: any };
{
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } }),
    p = await c.newPage(),
    cdp = await c.newCDPSession(p),
    size: Record<string, number> = {},
    kind: Record<string, string> = {};
  await cdp.send('Network.enable');
  cdp.on('Network.responseReceived', (e) => {
    const u = new URL(e.response.url).pathname;
    kind[e.requestId] = /\.glb|foliage|models/.test(u)
      ? 'models'
      : /\.js/.test(u)
        ? 'scripts'
        : /\.woff/.test(u)
          ? 'fonts'
          : /\.(webp|svg|jpg|png)/.test(u)
            ? 'images'
            : 'page';
  });
  cdp.on('Network.loadingFinished', (e) => {
    const k = kind[e.requestId] ?? 'page';
    size[k] = (size[k] ?? 0) + e.encodedDataLength;
  });
  const t0 = Date.now();
  await p.goto(`${process.env.BASE ?? 'http://localhost:3210'}/?debug`);
  await p.addScriptTag({ content: 'globalThis.__name ??= (f) => f' });
  await ready(p);
  const ms = Date.now() - t0;
  await p.evaluate(() =>
    (window as unknown as Kp).khmerPlay.session.start({
      mode: 'chol-chhoung',
      variant: 'classic',
      practice: false,
      players: [
        { id: 'a', displayName: 'A', avatar: 'dara', team: 0, kind: 'human', ready: true },
        { id: 'b', displayName: 'B', avatar: 'sreypov', team: 1, kind: 'bot', ready: true },
      ],
    }),
  );
  await p.waitForFunction(() => (window as unknown as Kp).khmerPlay.store.getState().status === 'active', null, {
    timeout: 20000,
  });
  const total = Object.values(size).reduce((a, x) => a + x, 0);
  console.log(
    `first playable: ${(total / 1048576).toFixed(2)} MB over the network`,
    Object.fromEntries(Object.entries(size).map(([k, v]) => [k, `${(v / 1048576).toFixed(2)} MB`])),
    `scene ready in ${ms} ms on localhost`,
  );
  await c.close();
}
const pct = (a: number[], q: number) => a[Math.floor((a.length - 1) * q)].toFixed(1);
for (const [label, size, throttle, touch] of [
  ['laptop 1440x900', [1440, 900], 1, false],
  ['phone-size 390x844, CPU slowed 4x', [390, 844], 4, true],
] as const) {
  const { page } = await open(b, [...size] as [number, number], {}, { touch }),
    cdp = await page.context().newCDPSession(page);
  await ready(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  const out: string[] = [];
  for (const mode of [
    'village',
    'chol-chhoung',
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
  ]) {
    if (mode === 'village') await page.keyboard.down('KeyW');
    else {
      await page.keyboard.up('KeyW');
      await page.evaluate(
        (m) =>
          (window as unknown as Kp).khmerPlay.session.start({
            mode: m,
            variant: 'classic',
            practice: false,
            players: [
              { id: 'a', displayName: 'A', avatar: 'dara', team: 0, kind: 'human', ready: true },
              { id: 'b', displayName: 'B', avatar: 'sreypov', team: 1, kind: 'bot', ready: true },
            ],
          }),
        mode,
      );
      await startPilot(page);
      await page.waitForFunction(() => (window as unknown as Kp).khmerPlay.store.getState().status === 'active', null, {
        timeout: 30000,
      });
    }
    const f = await page.evaluate(
      () =>
        new Promise<number[]>((done) => {
          const a: number[] = [];
          let last = performance.now();
          const end = last + 1800;
          const t = (n: number) => {
            a.push(n - last);
            last = n;
            if (n < end) requestAnimationFrame(t);
            else done(a.slice(3).sort((x, y) => x - y));
          };
          requestAnimationFrame(t);
        }),
    );
    out.push(`${mode} median ${pct(f, 0.5)} p95 ${pct(f, 0.95)} worst ${pct(f, 1)}`);
  }
  const q = await page.evaluate(() => {
    const d = (window as unknown as Kp).khmerPlay;
    return `${d.director.quality}, ${d.gl.info.render.triangles} triangles and ${d.gl.info.render.calls} draws per frame, shadows included`;
  });
  console.log(`${label} (${q})\n  ${out.join(' ms\n  ')} ms`);
  await page.context().close();
}
await b.close();
