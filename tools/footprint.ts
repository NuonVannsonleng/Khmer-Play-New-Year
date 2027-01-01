/** Prints which parts of the courtyard block a walking person, seen from above. npx tsx tools/footprint.ts [x0 x1 z0 z1 cell] */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const [x0 = -15, x1 = 15, z0 = -14, z1 = 5, cell = 0.3] = process.argv.slice(2).map(Number);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }),
  doc = await io.read('public/models/courtyard.glb'),
  W = Math.round((x1 - x0) / cell),
  H = Math.round((z1 - z0) / cell),
  hit = new Uint8Array(W * H);
for (const n of doc.getRoot().listNodes()) {
  const m = n.getMesh(),
    M = n.getWorldMatrix();
  if (!m) continue;
  let tris = 0;
  for (const p of m.listPrimitives()) {
    const P = p.getAttribute('POSITION')!,
      I = p.getIndices()!,
      v = (i: number) => {
        const e = P.getElement(I.getScalar(i), [0, 0, 0]);
        return [0, 1, 2].map((r) => M[r] * e[0] + M[4 + r] * e[1] + M[8 + r] * e[2] + M[12 + r]);
      };
    tris += I.getCount() / 3;
    if (n.getName() === 'far') continue;
    for (let i = 0; i < I.getCount(); i += 3) {
      const a = v(i),
        b = v(i + 1),
        c = v(i + 2),
        L = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2])),
        k = Math.max(1, Math.ceil(L / (cell * 0.5)));
      for (let s = 0; s <= k; s++)
        for (let t = 0; t <= k - s; t++) {
          const q = [0, 1, 2].map((r) => a[r] + ((b[r] - a[r]) * s) / k + ((c[r] - a[r]) * t) / k);
          if (q[1] < 0.22 || q[1] > 1.5) continue;
          const x = Math.floor((q[0] - x0) / cell),
            z = Math.floor((q[2] - z0) / cell);
          if (x >= 0 && z >= 0 && x < W && z < H) hit[z * W + x] = n.getName() === 'leaves' ? Math.max(1, hit[z * W + x]) : 2;
        }
    }
  }
  console.log(n.getName(), tris, 'triangles');
}
for (let z = 0; z < H; z++)
  console.log(
    (z0 + z * cell).toFixed(1).padStart(6) +
      ' ' +
      [...hit.slice(z * W, z * W + W)].map((h) => (h === 2 ? '#' : h ? '+' : '.')).join(''),
  );
