/** Usage: tsx tools/character.ts <id> — sculpts one character at two levels of detail. */
import { mkdirSync, statSync } from 'node:fs';
import { MeshoptSimplifier } from 'meshoptimizer';
import { SPECS } from './lib/specs';
import { BONES, buildRig } from './lib/skeleton';
import { MORPHS, buildHair, buildHead } from './lib/head';
import { buildBody } from './lib/body';
import { append, compact } from './lib/mesh';
import { kramaPng } from './lib/textures';
import { writeGlb } from './lib/glb';

const id = process.argv[2],
  s = SPECS.find((x) => x.id === id);
if (!s) throw new Error(`Unknown character ${id}`);
const t0 = Date.now();
await MeshoptSimplifier.ready;
mkdirSync('public/models', { recursive: true });
const rig = buildRig(s),
  png = s.sash
    ? await kramaPng('#bf2f33', '#f4e9dc', '#9f2228')
    : s.neckKrama
      ? await kramaPng('#27407a', '#f2ece0', '#1b2b57')
      : undefined;
const only = process.argv[3];
for (const [suffix, q] of [
  ['', 1],
  ['-lo', 0.3],
] as const) {
  if (only && (only === 'lo') !== (suffix === '-lo')) continue;
  const { body, krama } = buildBody(s, rig, q),
    { head, face, eyes, d } = buildHead(s, rig, q);
  append(body, head);
  append(body, buildHair(s, rig, d, q));
  append(body, eyes.lids);
  const file = `public/models/${id}${suffix}.glb`;
  await writeGlb(
    file,
    [
      { name: 'body', mesh: compact(body), mat: { name: 'body', rough: 0.9 } },
      { name: 'eyes', mesh: eyes.eyes, mat: { name: 'eyes', rough: 0.12 } },
      { name: 'face', mesh: face, mat: { name: 'face', rough: 0.5 }, morphNames: MORPHS },
      { name: 'krama', mesh: krama, mat: { name: 'krama', rough: 0.95, png } },
    ],
    { bones: BONES, J: rig.J },
  );
  console.log(
    file,
    `${Math.round((body.idx.length + face.idx.length + krama.idx.length + eyes.eyes.idx.length) / 3)} tris`,
    `${(statSync(file).size / 1024).toFixed(0)} KB`,
    `${((Date.now() - t0) / 1000).toFixed(1)}s`,
  );
}
