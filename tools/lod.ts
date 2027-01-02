/**
 * Makes the light copy of every model, for things further away and for slower devices. Reads the finished models and
 * writes `*-far.glb` beside them: npx tsx tools/lod.ts
 */
import { statSync } from 'node:fs';
import { type Document, type Node as GNode } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import { MORPHS } from './lib/head';
import { append, compact, emptyMesh, type Mesh } from './lib/mesh';
import { io, type PrimDef, writeGlb } from './lib/glb';
import { BONES, buildRig } from './lib/skeleton';
import { SPECS } from './lib/specs';

await MeshoptSimplifier.ready;
const files = await io();
/** Back to plain numbers in real size. Models are stored quantized, with their size on the node or in the skin. */
function read(n: GNode, J?: [number, number, number]): Mesh {
  const out = emptyMesh(),
    M = [...n.getWorldMatrix()] as number[],
    skin = n.getSkin();
  if (skin && J) {
    skin.getInverseBindMatrices()!.getElement(0, M);
    for (let r = 0; r < 3; r++) M[12 + r] += J[r];
  }
  for (const p of n.getMesh()!.listPrimitives()) {
    const m = emptyMesh(),
      get = (s: string) => p.getAttribute(s),
      P = get('POSITION')!,
      N = get('NORMAL')!,
      C = get('COLOR_0')!,
      U = get('TEXCOORD_0'),
      Jt = get('JOINTS_0'),
      W = get('WEIGHTS_0'),
      e: number[] = [];
    for (let i = 0; i < P.getCount(); i++) {
      P.getElement(i, e);
      for (let r = 0; r < 3; r++) m.pos.push(M[r] * e[0] + M[4 + r] * e[1] + M[8 + r] * e[2] + M[12 + r]);
      N.getElement(i, e);
      const l = Math.hypot(e[0], e[1], e[2]) || 1;
      m.nor.push(e[0] / l, e[1] / l, e[2] / l);
      C.getElement(i, e);
      m.col.push(e[0], e[1], e[2], C.getElementSize() > 3 ? e[3] : 1);
      if (U) m.uv.push(...(U.getElement(i, e) as number[]).slice(0, 2));
      else m.uv.push(0, 0);
      if (Jt && W) {
        m.joints.push(...(Jt.getElement(i, e) as number[]).slice(0, 4));
        m.weights.push(...(W.getElement(i, e) as number[]).slice(0, 4));
      }
    }
    m.idx = Array.from(p.getIndices()!.getArray()!);
    const T = p.listTargets();
    if (T.length)
      m.morphs = T.map((t) => {
        const q = t.getAttribute('POSITION')!,
          d: number[] = [];
        for (let i = 0; i < q.getCount(); i++) {
          q.getElement(i, e);
          for (let r = 0; r < 3; r++) d.push(M[r] * e[0] + M[4 + r] * e[1] + M[8 + r] * e[2]);
        }
        return d;
      });
    append(out, m);
  }
  return out;
}
const tris = (m: Mesh) => m.idx.length / 3;
/** Fewest triangles that still read as the same thing. Colour counts, so painted edges survive. */
function thin(m: Mesh, want: number, err = 0.06): Mesh {
  want = Math.round(want);
  if (tris(m) <= want) return m;
  const n = m.pos.length / 3,
    at = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    at.set(m.nor.slice(i * 3, i * 3 + 3), i * 6);
    at.set(m.col.slice(i * 4, i * 4 + 3), i * 6 + 3);
  }
  const pos = new Float32Array(m.pos),
    [idx] = MeshoptSimplifier.simplifyWithAttributes(
      new Uint32Array(m.idx),
      pos,
      3,
      at,
      6,
      [0.25, 0.25, 0.25, 0.6, 0.6, 0.6],
      null,
      want * 3,
      err,
      ['Permissive', 'Prune'],
    );
  return compact({ ...m, idx: Array.from(idx) });
}
const meshes = (d: Document) =>
  d
    .getRoot()
    .listNodes()
    .filter((n) => n.getMesh());
const kb = (f: string) => `${(statSync(f).size / 1024).toFixed(0)} KB`;

async function scenery(name: string, want: (n: string, t: number) => [number, number]) {
  const d = await files.read(`public/models/${name}.glb`),
    prims: PrimDef[] = [],
    lines: string[] = [];
  for (const n of meshes(d)) {
    const mat = n.getMesh()!.listPrimitives()[0].getMaterial()!,
      tex = mat.getBaseColorTexture();
    const a = read(n),
      b = tex ? a : thin(a, ...want(n.getName(), tris(a)));
    lines.push(`${n.getName()} ${tris(a)}>${tris(b)}`);
    prims.push({
      name: n.getName(),
      mesh: b,
      mat: {
        name: mat.getName(),
        rough: mat.getRoughnessFactor(),
        doubleSided: mat.getDoubleSided(),
        ...(tex && { png: tex.getImage()! }),
      },
    });
  }
  const f = `public/models/${name}-far.glb`;
  await writeGlb(f, prims);
  console.log(f, kb(f), lines.join(', '));
}
const only = process.argv[2];
if (!only || only === 'scenery') {
  await scenery('kit', (n, t) =>
    /leaves/.test(n) ? [Math.max(120, t * 0.3), 0.2] : [Math.max(60, Math.min(700, t * 0.14)), 0.08],
  );
  await scenery('home', (n, t) => [n.startsWith('item') ? Math.max(120, t * 0.25) : Math.max(150, t * 0.3), 0.03]);
  for (const f of ['courtyard', 'village'])
    await scenery(f, (n, t) => [n === 'leaves' ? t * 0.25 : t * (n === 'near' ? 0.17 : 0.3), n === 'leaves' ? 0.05 : 0.01]);
}
if (!only || only === 'people')
  for (const s of SPECS) {
    const d = await files.read(`public/models/${s.id}-lo.glb`),
      rig = buildRig(s),
      J = rig.J[BONES[0][0]] as [number, number, number],
      get = (k: string) => {
        const n = meshes(d).find((x) => x.getName() === k);
        return n ? read(n, J) : emptyMesh();
      },
      near = get('body'),
      shawl = meshes(d).find((x) => x.getName() === 'krama'),
      png = shawl?.getMesh()!.listPrimitives()[0].getMaterial()!.getBaseColorTexture()!.getImage();
    // the one you play with on a phone: the same person, with the face that moves
    const g = `public/models/${s.id}-mid.glb`,
      mid: PrimDef[] = [
        { name: 'body', mesh: thin(near, 6200, 0.03), mat: { name: 'body', rough: 0.9 } },
        { name: 'eyes', mesh: thin(get('eyes'), 420, 0.03), mat: { name: 'eyes', rough: 0.12 } },
        { name: 'face', mesh: get('face'), mat: { name: 'face', rough: 0.5 }, morphNames: MORPHS },
      ];
    if (shawl)
      mid.push({ name: 'krama', mesh: thin(read(shawl, J), 1200, 0.03), mat: { name: 'krama', rough: 0.95, png: png! } });
    await writeGlb(g, mid, { bones: BONES, J: rig.J });
    console.log(g, kb(g), mid.map((p) => `${p.name} ${tris(p.mesh)}`).join(', '));
    const body = thin(near, 2200, 0.05),
      f0 = get('face');
    delete f0.morphs;
    // at a distance eyes, face and body are one surface, so a person is one draw
    append(body, thin(f0, 260, 0.03));
    append(body, thin(get('eyes'), 120, 0.05));
    const prims: PrimDef[] = [{ name: 'body', mesh: body, mat: { name: 'body', rough: 0.9 } }];
    if (shawl)
      prims.push({
        name: 'krama',
        mesh: thin(read(shawl, J), 400, 0.05),
        mat: {
          name: 'krama',
          rough: 0.95,
          png: png!,
        },
      });
    const f = `public/models/${s.id}-far.glb`;
    await writeGlb(f, prims, { bones: BONES, J: rig.J });
    console.log(f, kb(f), prims.map((p) => `${p.name} ${tris(p.mesh)}`).join(', '));
  }
