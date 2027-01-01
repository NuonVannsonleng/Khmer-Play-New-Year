/** Writes the cast as plain glTF 2.0 with named animation clips, for Blender or any other tool.
 *  npx tsx tools/bake-clips.ts [ids] → art/export/<id>.glb (the game itself plays the same clips live from src/scene/clips.ts) */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

const ids = (process.argv[2] ?? 'dara,vannak,sreypov,rith').split(',');
const js = (
  await build({
    entryPoints: ['tools/viewer/export.ts'],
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
const port = (srv.address() as { port: number }).port;
const b = await chromium.launch({ channel: 'chrome', headless: true });
mkdirSync('art/export', { recursive: true });
await Promise.all(
  ids.map(async (id) => {
    const p = await b.newPage();
    p.on('pageerror', (e) => console.log(id, String(e)));
    await p.addInitScript('globalThis.__name ??= (f) => f');
    await p.goto(`http://127.0.0.1:${port}/`);
    await p.waitForFunction('window.done', null, { timeout: 30000 });
    const r = (await p.evaluate(
      (x) => (window as unknown as { bake(i: string): Promise<{ b64: string; clips: number }> }).bake(x),
      id,
    )) as { b64: string; clips: number };
    const bytes = Buffer.from(r.b64, 'base64');
    writeFileSync(`art/export/${id}.glb`, bytes);
    // read it back: a file nobody can open is not a deliverable
    const d = await new NodeIO().registerExtensions(ALL_EXTENSIONS).readBinary(bytes),
      root = d.getRoot();
    console.log(
      `${id}: ${(bytes.length / 1048576).toFixed(1)} MB, ${root.listAnimations().length} clips, ${root.listSkins()[0]?.listJoints().length} joints`,
    );
  }),
);
await b.close();
srv.close();
