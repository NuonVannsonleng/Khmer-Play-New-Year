/** Regenerates docs/evidence from the running site. BASE=http://localhost:3210 npx tsx tools/evidence.ts [shots|studies|turntable|desktop|phone] */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { build } from 'esbuild';
import type { Browser, Page } from 'playwright-core';
import sharp from 'sharp';
import { launch, open, ready } from '../tests/browser/lib';
import { startPilot } from '../tests/browser/pilot';

const OUT = 'docs/evidence',
  want = process.argv[2]?.split(',') ?? ['shots', 'studies', 'turntable', 'desktop', 'phone'];
mkdirSync(OUT, { recursive: true });
const b = await launch();
type Kp = { khmerPlay: any };
const start = (p: Page, mode: string, variant = 'classic', seed?: number) =>
  p.evaluate(
    ([m, v, s]) => {
      const k = (window as unknown as Kp).khmerPlay;
      return k.session.open({
        matchId: 'evidence',
        mode: m,
        variant: v,
        practice: false,
        difficulty: 'normal',
        assist: false,
        seed: s ?? 7,
        players: [
          { id: 'a', displayName: 'Dara', avatar: 'dara', team: 0, kind: 'human', ready: true },
          { id: 'b', displayName: 'Sreypov', avatar: 'sreypov', team: 1, kind: 'bot', ready: true },
        ],
      });
    },
    [mode, variant, seed] as const,
  );
const active = (p: Page) =>
  p.waitForFunction(() => (window as unknown as Kp).khmerPlay.store.getState().status === 'active', null, { timeout: 20000 });
const jpg = async (p: Page, name: string) => {
  await sharp(await p.screenshot())
    .jpeg({ quality: 86 })
    .toFile(`${OUT}/${name}.jpg`);
};

async function shots() {
  const jobs: [string, [number, number], object, boolean, (p: Page) => Promise<unknown>][] = [
    ['hub-desktop', [1440, 900], {}, false, (p) => p.waitForTimeout(1300)],
    ['hub-laptop-short', [1280, 620], {}, false, (p) => p.waitForTimeout(1300)],
    ['hub-first-visit', [1440, 900], { met: false }, false, (p) => p.waitForTimeout(1500)],
    [
      'hub-join',
      [1440, 900],
      {},
      false,
      async (p) => {
        await p.evaluate(() => (window as unknown as Kp).khmerPlay.session.goTo('lort-antaek'));
        await p.waitForFunction(() => (window as unknown as Kp).khmerPlay.store.getState().near === 'lort-antaek', null, {
          timeout: 20000,
        });
        await p.waitForTimeout(1500);
      },
    ],
    [
      'hub-games',
      [1440, 900],
      {},
      false,
      async (p) => {
        await p.evaluate(() => (window as unknown as Kp).khmerPlay.session.overlay({ kind: 'games', mode: 'leak-kanseng' }));
        await p.waitForTimeout(700);
      },
    ],
    [
      'setup-phone',
      [390, 844],
      {},
      true,
      async (p) => {
        await p.evaluate(() =>
          (window as unknown as Kp).khmerPlay.session.overlay({ kind: 'setup', mode: 'lort-antaek', local: false }),
        );
        await p.waitForTimeout(700);
      },
    ],
    ['hub-phone', [390, 844], {}, true, (p) => p.waitForTimeout(1300)],
    ['hub-khmer-night', [1440, 900], { locale: 'km', theme: 'night' }, false, (p) => p.waitForTimeout(1300)],
    [
      'match-khmer-night-phone',
      [390, 844],
      { locale: 'km', theme: 'night' },
      true,
      async (p) => {
        await start(p, 'teanh-proat');
        await startPilot(p);
        await active(p);
        await p.waitForTimeout(3500);
      },
    ],
    [
      'rules-drawer',
      [1440, 900],
      {},
      false,
      async (p) => {
        await p.evaluate(() =>
          (window as unknown as Kp).khmerPlay.session.overlay({ kind: 'rules', mode: 'bos-angkunh', variant: 'classic' }),
        );
        await p.waitForTimeout(3500);
      },
    ],
    [
      'debug-camera',
      [1440, 900],
      {},
      false,
      async (p) => {
        await p.evaluate(() => {
          const k = (window as unknown as Kp).khmerPlay;
          k.director.debugOrbit = 2.1;
          k.store.setState({ overlay: null });
          return k.session.open({
            matchId: 'dbg',
            mode: 'teanh-proat',
            variant: 'classic',
            practice: false,
            difficulty: 'normal',
            assist: false,
            seed: 7,
            players: [
              { id: 'a', displayName: 'Dara', avatar: 'dara', team: 0, kind: 'human', ready: true },
              { id: 'b', displayName: 'Sreypov', avatar: 'sreypov', team: 1, kind: 'bot', ready: true },
            ],
          });
        });
        await p.waitForTimeout(3000);
      },
    ],
  ];
  const at: Record<string, number> = {
    'chol-chhoung': 2100,
    'bos-angkunh': 4200,
    'teanh-proat': 5000,
    'leak-kanseng': 6000,
    'chab-kon-khlaeng': 5200,
    'sdaech-chong': 9000,
    'kouh-traloak': 7000,
    'lort-antaek': 2900,
    'kouh-traloak:race': 5000,
    'kouh-traloak:claps': 9000,
    'sdaech-chong:challenges': 6000,
  };
  for (const [id, ms] of Object.entries(at))
    jobs.push([
      `game-${id.replace(':', '-')}`,
      [1440, 900],
      {},
      false,
      async (p) => {
        const [m, v] = id.split(':');
        await start(p, m, v);
        await startPilot(p);
        await active(p);
        await p.waitForTimeout(ms);
      },
    ]);
  await Promise.all(
    [0, 1, 2].map(async () => {
      for (let j = jobs.shift(); j; j = jobs.shift()) {
        const { page } = await open(b, j[1], { practiced: [], ...j[2] }, { touch: j[3] });
        await ready(page);
        await j[4](page);
        await jpg(page, j[0]);
        await page.context().close();
      }
    }),
  );
}

/** Close-ups cut from live scenes: each names a bone to centre on. */
async function studies() {
  const list: [string, string, string, string, number, number][] = [
    ['throwing-cloth', 'chol-chhoung', 'dara', 'handR', 300, 1500],
    ['rope-grip', 'teanh-proat', 'sreypov', 'handL', 300, 2600],
    ['cord-grip', 'kouh-traloak', 'dara', 'handL', 300, 3000],
    ['seed-flick', 'bos-angkunh', 'dara', 'handR', 300, 1900],
  ];
  const cut: { name: string; buf: Buffer; s: number }[] = [];
  // one at a time: these render at twice the pixels
  for (const [name, mode, who, bone, size, ms] of list) {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }),
      p = await c.newPage();
    await p.addInitScript('globalThis.__name ??= (f) => f');
    await p.goto(`${process.env.BASE ?? 'http://localhost:3210'}/?debug`);
    await ready(p);
    await p.evaluate(() => (window as unknown as Kp).khmerPlay.prefs.getState().set({ quality: 'high' }));
    await start(p, mode);
    await active(p);
    await p.waitForTimeout(ms);
    const at = await p.evaluate(
      ([w, n]) => {
        const d = (window as unknown as Kp).khmerPlay.director,
          a = d.match.root.getObjectByName(`actor-${w}`),
          v = a.getObjectByName(n).getWorldPosition(a.position.clone()).project(d.camera);
        document.querySelectorAll<HTMLElement>('.in-match').forEach((e) => (e.style.visibility = 'hidden'));
        return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
      },
      [who, bone] as const,
    );
    const shot = sharp(await p.screenshot()),
      s = size * 2,
      left = Math.round(Math.min(2880 - s, Math.max(0, at.x * 2 - s / 2))),
      top = Math.round(Math.min(1800 - s, Math.max(0, at.y * 2 - s / 2)));
    const buf = await shot.extract({ left, top, width: s, height: s }).png().toBuffer();
    await c.close();
    cut.push({ name, buf, s });
  }
  await sharp({ create: { width: cut.length * 616, height: 600, channels: 3, background: '#faf6f0' } })
    .composite(cut.map((x, i) => ({ input: x.buf, left: i * 616, top: 0 })))
    .jpeg({ quality: 88 })
    .toFile(`${OUT}/study-hands-and-props.jpg`);
  const board = (out: string, entry: string, q: string, size: string) =>
    spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'tools/viewer/shot.ts', `${OUT}/${out}.png`, q, size], {
      env: { ...process.env, ENTRY: entry },
      stdio: 'inherit',
    });
  board('study-cast', 'tools/viewer/main.ts', 'ids=dara,vannak,sreypov,rith&views=20', '1600x900');
  board('study-lead-turnaround', 'tools/viewer/main.ts', 'ids=dara&views=0,90,180', '1400x900');
  board(
    'study-action-silhouettes',
    'tools/viewer/poses.ts',
    'set=toss:dara:0.45:60,brace:rith:0.4:70,henGuard:sreypov:0.5:10,jumpAir:vannak:0.3:50&cols=4&gap=1.9',
    '1600x700',
  );
}

/** Turns a list of timed frames into a video, inside the browser, because this machine has no encoder. */
async function encode(
  frames: { t: number; data: string }[],
  w: number,
  h: number,
  file: string,
  sound?: { t: number; data: string },
) {
  const c = await b.newContext({ viewport: { width: 400, height: 300 } }),
    p = await c.newPage();
  await p.addInitScript('globalThis.__name ??= (f) => f');
  await p.goto('about:blank');
  await p.evaluate(
    ([W, H]) => {
      const k = document.createElement('canvas');
      k.width = W;
      k.height = H;
      document.body.append(k);
      const x = window as any;
      x.c = k;
      x.g = k.getContext('2d');
      x.fr = [];
    },
    [w, h],
  );
  for (let i = 0; i < frames.length; i += 60)
    await p.evaluate(
      async (f) => {
        const x = window as any;
        for (const q of f) {
          const r = await fetch(`data:image/jpeg;base64,${q.data}`);
          x.fr.push({ t: q.t, b: await createImageBitmap(await r.blob()) });
        }
      },
      frames.slice(i, i + 60),
    );
  const out = await p.evaluate(async (snd) => {
    const x = window as any,
      stream: MediaStream = x.c.captureStream(30);
    let begin = () => {};
    if (snd) {
      const a = new AudioContext(),
        to = a.createMediaStreamDestination(),
        src = a.createBufferSource();
      await a.resume();
      src.buffer = await a.decodeAudioData(await (await fetch(`data:audio/webm;base64,${snd.data}`)).arrayBuffer());
      src.connect(to);
      stream.addTrack(to.stream.getAudioTracks()[0]);
      const lead = x.fr[0].t - snd.t;
      begin = () => src.start(a.currentTime + Math.max(0, -lead), Math.max(0, lead));
    }
    const rec = new MediaRecorder(stream, {
        mimeType: snd ? 'video/webm;codecs=vp9,opus' : 'video/webm;codecs=vp9',
        videoBitsPerSecond: 2_400_000,
      }),
      parts: Blob[] = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    const end = new Promise((r) => (rec.onstop = r));
    x.g.drawImage(x.fr[0].b, 0, 0, x.c.width, x.c.height);
    rec.start(500);
    begin();
    const t0 = performance.now(),
      base = x.fr[0].t;
    let i = 0;
    await new Promise<void>((done) => {
      const tick = () => {
        const t = (performance.now() - t0) / 1000;
        while (i < x.fr.length - 1 && x.fr[i + 1].t - base <= t) i++;
        x.g.drawImage(x.fr[i].b, 0, 0, x.c.width, x.c.height);
        if (i >= x.fr.length - 1) setTimeout(done, 300);
        else requestAnimationFrame(tick);
      };
      tick();
    });
    rec.stop();
    await end;
    const u = new Uint8Array(await new Blob(parts).arrayBuffer());
    let s = '';
    for (let k = 0; k < u.length; k += 32768) s += String.fromCharCode(...u.subarray(k, k + 32768));
    return btoa(s);
  }, sound ?? null);
  writeFileSync(`${OUT}/${file}`, Buffer.from(out, 'base64'));
  await c.close();
}

/** A whole match from the hub to the result and a replay, recorded as the page paints it. */
async function play(name: string, size: [number, number], touch: boolean) {
  const { page } = await open(b, size, { practiced: ['chol-chhoung'], difficulty: 'easy' }, { touch }),
    cdp = await page.context().newCDPSession(page),
    frames: { t: number; data: string }[] = [];
  await ready(page);
  cdp.on('Page.screencastFrame', (e) => {
    frames.push({ t: e.metadata.timestamp ?? 0, data: e.data });
    void cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId });
  });
  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 82,
    maxWidth: size[0],
    maxHeight: size[1],
    everyNthFrame: 2,
  });
  // the game's own output, tapped before the speakers
  const from = await page.evaluate(async () => {
    const w = window as any,
      a = w.khmerPlay.audio;
    a.unlock();
    await a.ctx.resume();
    const to = a.ctx.createMediaStreamDestination();
    a.master.connect(to);
    w.rec = new MediaRecorder(to.stream, { mimeType: 'audio/webm;codecs=opus' });
    w.parts = [];
    w.rec.ondataavailable = (e: BlobEvent) => w.parts.push(e.data);
    w.rec.start(500);
    return Date.now() / 1000;
  });
  await page.waitForTimeout(1000);
  // walk from the gate to the first circle, as a visitor would
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => (window as unknown as Kp).khmerPlay.store.getState().near === 'chol-chhoung', null, {
    timeout: 20000,
  });
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(900);
  await page.locator('.join .btn-main').click();
  await page.locator('dialog[open]').waitFor();
  await page.waitForTimeout(1800);
  await page.locator('dialog[open] button[type=submit]').click();
  await startPilot(page);
  console.log(name, 'match started');
  await page.waitForFunction(() => (window as unknown as Kp).khmerPlay.store.getState().status === 'result', null, {
    timeout: 150000,
  });
  await page.waitForTimeout(2600);
  const r = await page.evaluate(() => (window as unknown as Kp).khmerPlay.store.getState().outcome.stats);
  await cdp.send('Page.stopScreencast');
  const data = await page.evaluate(async () => {
    const w = window as any,
      end = new Promise((q) => (w.rec.onstop = q));
    w.rec.stop();
    await end;
    const u = new Uint8Array(await new Blob(w.parts).arrayBuffer());
    let q = '';
    for (let k = 0; k < u.length; k += 32768) q += String.fromCharCode(...u.subarray(k, k + 32768));
    return btoa(q);
  });
  await page.context().close();
  console.log(name, 'encoding', Math.round(frames.at(-1)!.t - frames[0].t), 's');
  await encode(frames, size[0], size[1], `${name}.webm`, { t: from, data });
  console.log(name, frames.length, 'frames', JSON.stringify(r));
}

async function turntable() {
  const js = (
    await build({
      entryPoints: ['tools/viewer/main.ts'],
      bundle: true,
      format: 'esm',
      write: false,
      outfile: 'main.js',
      target: 'es2022',
      logLevel: 'error',
      tsconfig: 'tsconfig.json',
    })
  ).outputFiles[0].contents;
  const srv = createServer((q, r) => {
    const u = q.url!.split('?')[0];
    if (u === '/main.js') {
      r.setHeader('content-type', 'text/javascript');
      r.end(js);
    } else if (u.startsWith('/models/') && !u.includes('..') && existsSync(`public${u}`)) r.end(readFileSync(`public${u}`));
    else {
      r.setHeader('content-type', 'text/html');
      r.end(readFileSync('tools/viewer/index.html'));
    }
  }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const c = await b.newContext({ viewport: { width: 1280, height: 720 } }),
    p = await c.newPage();
  await p.addInitScript('globalThis.__name ??= (f) => f');
  await p.goto(`http://127.0.0.1:${(srv.address() as { port: number }).port}/?ids=dara,vannak,sreypov,rith`);
  await p.waitForFunction('window.done', null, { timeout: 30000 });
  const frames: { t: number; data: string }[] = [],
    n = 200;
  for (let i = 0; i < n; i++)
    frames.push({
      t: i / 25,
      data: await p.evaluate(
        (a) => {
          (window as any).spin(a);
          return document.querySelector('canvas')!.toDataURL('image/jpeg', 0.88).split(',')[1];
        },
        (i / n) * Math.PI * 2,
      ),
    });
  await c.close();
  srv.close();
  await encode(frames, 1280, 720, 'turntable.webm');
  console.log('turntable', n, 'frames');
}
const all: Record<string, (b: Browser) => Promise<void>> = {
  shots,
  studies,
  turntable,
  desktop: () => play('playthrough-desktop', [1280, 720], false),
  phone: () => play('playthrough-phone', [390, 844], true),
};
for (const w of want.includes('shots') ? ['shots'] : []) await all[w](b);
await Promise.all(want.filter((w) => w !== 'shots').map((w) => all[w](b)));
await b.close();
