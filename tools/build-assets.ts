/** Rebuild every generated model. `npm run assets [names…]`. Bundles the sculptors once, then runs them in parallel processes. */
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { SPECS } from './lib/specs';

async function main() {
  const entries: Record<string, string> = { character: 'tools/character.ts' };
  const { existsSync } = await import('node:fs');
  if (existsSync('tools/world.ts')) entries.world = 'tools/world.ts';
  if (existsSync('tools/bake-clips.ts')) entries.clips = 'tools/bake-clips.ts';
  await build({
    entryPoints: entries,
    outdir: 'node_modules/.cache/kp-assets',
    outExtension: { '.js': '.mjs' },
    bundle: true,
    packages: 'external',
    platform: 'node',
    format: 'esm',
    target: 'node22',
    logLevel: 'error',
  });
  const wanted = process.argv.slice(2),
    jobs: string[][] = SPECS.flatMap((s) => ['hi', 'lo'].map((l) => ['character', s.id, l]));
  if (entries.world) jobs.push(['world']);
  const q = jobs.filter((j) => !wanted.length || wanted.some((w) => j.includes(w)));
  const t0 = Date.now();
  let failed = 0;
  const run = (j: string[]) =>
    new Promise<void>((res) => {
      const p = spawn(process.execPath, [`node_modules/.cache/kp-assets/${j[0]}.mjs`, ...j.slice(1)], {
        stdio: ['ignore', 'inherit', 'inherit'],
      });
      p.on('exit', (c) => {
        if (c) failed++;
        res();
      });
    });
  const workers = Math.max(2, Math.min(6, availableParallelism() - 3));
  await Promise.all(
    Array.from({ length: workers }, async () => {
      for (let j = q.shift(); j; j = q.shift()) await run(j);
    }),
  );
  if (entries.clips && !wanted.length) await run(['clips']);
  console.log(`assets done in ${((Date.now() - t0) / 1000).toFixed(1)}s${failed ? `, ${failed} FAILED` : ''}`);
  process.exit(failed ? 1 : 0);
}
void main();
