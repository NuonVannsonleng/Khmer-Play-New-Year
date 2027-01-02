/** What a frame really costs, with the display's frame limit off. BASE=… SIZE=1920x1080 DPR=1.5 npx tsx tests/browser/cost.ts */
import { chromium } from 'playwright-core';
import { BASE, ready, TAUGHT } from './lib';

const [w, h] = (process.env.SIZE ?? '1920x1080').split('x').map(Number),
  dpr = Number(process.env.DPR ?? 1),
  tiers = (process.env.Q ?? 'auto').split(','),
  parts = !!process.env.PARTS;
const b = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--use-angle=d3d11',
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--mute-audio',
    '--disable-gpu-vsync',
    '--disable-frame-rate-limit',
    ...(process.env.GPU ? [`--${process.env.GPU}`] : []),
  ],
});

for (const q of tiers) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: !!process.env.TOUCH }),
    p = await c.newPage();
  await p.addInitScript('globalThis.__name ??= (f) => f');
  await p.addInitScript(
    (v) => localStorage.setItem('khmer-play', v),
    JSON.stringify({ version: 2, met: true, walked: true, taught: TAUGHT, quality: q }),
  );
  if (process.env.NOAA)
    await p.addInitScript(() => {
      const g = HTMLCanvasElement.prototype.getContext as any;
      (HTMLCanvasElement.prototype as any).getContext = function (k: string, o: any) {
        return g.call(this, k, k === 'webgl2' ? { ...o, antialias: false } : o);
      };
    });
  await p.goto(`${BASE}/?debug`);
  await ready(p);
  await p.evaluate(() => (window as any).khmerPlay.director.village.settled);
  await p.waitForTimeout(2500);
  const run = (off: string) =>
    p.evaluate(async (off) => {
      const k = (window as any).khmerPlay,
        d = k.director,
        W = d.world,
        gl = k.gl,
        undo: (() => void)[] = [];
      const hide = (o: any) => {
        if (!o) return;
        const was = o.visible;
        o.visible = false;
        undo.push(() => (o.visible = was));
      };
      const ground = W.land.children.find((m: any) => m.geometry?.type === 'PlaneGeometry'),
        sky = W.group.children.find((m: any) => m.geometry?.type === 'SphereGeometry');
      if (off === 'ground') hide(ground);
      if (off === 'sky') hide(sky);
      if (off === 'leaves') {
        W.foliage.forEach((f: any) => hide(f.mesh));
      }
      if (off === 'grass') hide(W.life.root);
      if (off === 'people') d.village.places.forEach((x: any) => hide(x.actor.group.parent && x.actor.group.children[0]));
      if (off === 'shadow') {
        const c0 = W.cull.bind(W);
        W.cull = (c: any) => {
          c0(c);
          gl.shadowMap.needsUpdate = false;
        };
        undo.push(() => delete W.cull);
      }
      if (off === 'map') hide(W.map.root);
      if (off === 'all') hide(W.group);
      if (off === 'actors')
        d.scene.traverseVisible(
          (m: any) => m.isSkinnedMesh && undo.push(() => 0) && m.layers.set(5) === undefined && undo.push(() => m.layers.set(0)),
        );
      if (off === 'glass')
        d.scene.traverseVisible((m: any) => m.material?.transparent && undo.push(() => m.layers.set(0)) && m.layers.set(5));
      if (off === 'shade')
        d.scene.traverse((m: any) => {
          if (m.isMesh && m.receiveShadow) {
            m.receiveShadow = false;
            undo.push(() => (m.receiveShadow = true));
          }
        });
      if (off === 'light') {
        const o = d.scene.overrideMaterial;
        d.scene.overrideMaterial = new (ground.material.constructor.__proto__ as any)();
        undo.push(() => (d.scene.overrideMaterial = o));
      }
      let cpu = 0,
        n = 0;
      const f0 = d.frame.bind(d),
        r0 = gl.render.bind(gl);
      d.frame = (x: number) => {
        const t = performance.now();
        f0(x);
        cpu += performance.now() - t;
      };
      let sub = 0;
      gl.render = (a: any, b: any) => {
        const t = performance.now();
        r0(a, b);
        sub += performance.now() - t;
      };
      const px = new Uint8Array(4),
        ctx = gl.getContext();
      const t0 = performance.now();
      await new Promise<void>((ok) => {
        const go = () => {
          ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, px); // wait for the graphics card, so the time is real
          n++;
          if (performance.now() - t0 > 1500) ok();
          else requestAnimationFrame(go);
        };
        requestAnimationFrame(go);
      });
      const ms = (performance.now() - t0) / n;
      delete d.frame;
      gl.render = r0;
      undo.forEach((u) => u());
      const e = ctx.getExtension('WEBGL_debug_renderer_info');
      return {
        ms: +ms.toFixed(2),
        frame: +(cpu / n).toFixed(2),
        submit: +(sub / n).toFixed(2),
        tris: gl.info.render.triangles,
        calls: gl.info.render.calls,
        px: `${ctx.drawingBufferWidth}x${ctx.drawingBufferHeight}`,
        gpu: ctx.getParameter(e.UNMASKED_RENDERER_WEBGL).slice(0, 60),
        q: d.quality,
      };
    }, off);
  await p.evaluate(() => ((window as any).khmerPlay.director.unlimited = true));
  for (const mode of (process.env.MODES ?? 'village').split(',')) {
    if (mode !== 'village') {
      await p.evaluate(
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
        mode,
      );
      await p.waitForFunction(() => (window as any).khmerPlay.store.getState().status === 'active', null, { timeout: 30000 });
      await p.waitForTimeout(700);
    }
    const base = await run('');
    console.log(
      `${q} ${mode}: ${base.ms} ms (script ${base.frame}, sending ${base.submit}), ${base.tris} triangles, ${base.calls} draws, ${base.px}, ${base.q}`,
    );
  }
  if (parts)
    for (const o of (process.env.PARTS === '1' ? 'ground,sky,leaves,grass,people,shadow,map' : process.env.PARTS!).split(',')) {
      const r = await run(o);
      console.log(`   without ${o}: ${r.ms} ms, ${r.tris} triangles, ${r.calls} draws`);
    }
  await c.close();
}
await b.close();
