/** tsx tools/viewer/shot.ts out.png "ids=dara&views=0,45,90,180" [w] [h] */
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
const jobs: [string, string, number, number][] = [];
for (let i = 2; i < process.argv.length; i += 3) {
  const [w, h] = (process.argv[i + 2] ?? '1400x800').split('x').map(Number);
  jobs.push([process.argv[i], process.argv[i + 1], w, h]);
}
const b = await build({
  entryPoints: [process.env.ENTRY ?? 'tools/viewer/main.ts'],
  bundle: true,
  format: 'esm',
  write: false,
  outfile: 'main.js',
  target: 'es2022',
  logLevel: 'error',
  tsconfig: 'tsconfig.json',
  define: { 'process.env.NEXT_PUBLIC_ROOT': '""', 'process.env.NODE_ENV': '"production"' },
});
const js = b.outputFiles[0].contents;
const srv = createServer((q, r) => {
  const u = q.url!.split('?')[0];
  if (u === '/main.js') {
    r.setHeader('content-type', 'text/javascript');
    r.end(js);
  } else if (u.startsWith('/models/') && existsSync('public' + u)) r.end(readFileSync('public' + u));
  else {
    r.setHeader('content-type', 'text/html');
    r.end(readFileSync('tools/viewer/index.html'));
  }
}).listen(0);
const port = (srv.address() as { port: number }).port,
  br = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
  });
await Promise.all(
  jobs.map(async ([out, qs, w, h]) => {
    const p = await br.newPage({ viewport: { width: w, height: h } });
    p.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'log') console.log(m.text().slice(0, 600));
    });
    p.on('pageerror', (e) => {
      console.log('ERR', e.message);
      void p.evaluate('window.done = true').catch(() => {});
    });
    await p.goto(`http://localhost:${port}/?${qs}`);
    await p.waitForFunction('window.done', null, { timeout: 45000 }).catch(() => console.log('timeout', out));
    await p.screenshot({ path: out });
  }),
);
await br.close();
srv.close();
process.exit(0);
