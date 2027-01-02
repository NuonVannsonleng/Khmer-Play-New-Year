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
/**
 * For things people built. Thinning a house as a whole throws away its roof, because flat boards are the cheapest thing to
 * lose. So every board is thinned on its own, by a few centimetres at most, and then only the smallest pieces go.
 */
function built(m: Mesh, want: number, err: number, tiled = false): Mesh {
  let n = m.pos.length / 3;
  const up = Array.from({ length: n }, (_, i) => i),
    top = (i: number): number => {
      while (up[i] !== i) i = up[i] = up[up[i]];
      return i;
    },
    seen = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const k = [0, 1, 2].map((r) => Math.round(m.pos[i * 3 + r] * 2000)).join();
    const o = seen.get(k);
    if (o === undefined) seen.set(k, i);
    else up[top(i)] = top(o);
  }
  for (let i = 0; i < m.idx.length; i += 3) for (const j of [1, 2]) up[top(m.idx[i + j])] = top(m.idx[i]);
  const parts = new Map<number, number[]>();
  for (let i = 0; i < m.idx.length; i += 3) {
    const k = top(m.idx[i]);
    let l = parts.get(k);
    if (!l) parts.set(k, (l = []));
    l.push(m.idx[i], m.idx[i + 1], m.idx[i + 2]);
  }
  // roof tiles lie in rows: five of them become one longer tile
  const rows = new Map<string, { x0: number; x1: number; lo: number[]; hi: number[]; c: number[] }[]>();
  for (const [k, idx] of parts) {
    const vs = [...new Set(idx)],
      P = vs.map((v) => m.pos.slice(v * 3, v * 3 + 3)),
      c = [0, 1, 2, 3].map((r) => vs.reduce((q, v) => q + m.col[v * 4 + r], 0) / vs.length);
    if (!tiled || ![24, 27].includes(idx.length) || c[0] < c[1] * 1.7) continue;
    parts.delete(k);
    const lo = P.reduce((q, v) => (v[1] < q[1] ? v : q)),
      hi = P.reduce((q, v) => (v[1] > q[1] ? v : q)),
      row = `${Math.sign(lo[2] - hi[2])} ${lo[1].toFixed(2)} ${lo[2].toFixed(2)}`,
      xs = P.map((v) => v[0]),
      list = rows.get(row) ?? [];
    rows.set(row, list);
    // the front edge of a tile stands a little above the row below
    list.push({ x0: Math.min(...xs), x1: Math.max(...xs), lo: [0, lo[1] + 0.05, lo[2]], hi, c });
  }
  for (const list of rows.values()) {
    list.sort((p, q) => p.x0 - q.x0);
    for (let i = 0; i < list.length; i += 5) {
      const q = list.slice(i, i + 5),
        next = list[i + 5],
        x0 = q[0].x0,
        x1 = next ? next.x0 : q[q.length - 1].x1,
        { lo, hi } = q[0],
        b = m.pos.length / 3,
        s = Math.sign(lo[2] - hi[2]),
        l = Math.hypot(hi[1] - lo[1], hi[2] - lo[2]),
        nor = [0, Math.abs(lo[2] - hi[2]) / l, (s * (hi[1] - lo[1])) / l],
        c = [0, 1, 2, 3].map((r) => q.reduce((v, t) => v + t.c[r], 0) / q.length);
      for (const [x, e] of [
        [x0, lo],
        [x1, lo],
        [x1, hi],
        [x0, hi],
      ] as const) {
        m.pos.push(x, e[1], e[2]);
        m.nor.push(...nor);
        m.col.push(...c);
        m.uv.push(0, 0);
      }
      parts.set(-b, s > 0 ? [b, b + 1, b + 2, b, b + 2, b + 3] : [b, b + 2, b + 1, b, b + 3, b + 2]);
    }
  }
  n = m.pos.length / 3;
  const pos = new Float32Array(m.pos),
    at = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) at.set(m.col.slice(i * 4, i * 4 + 3), i * 3);
  const list = [...parts.values()].map((idx) => {
    let area = 0;
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = idx.slice(i, i + 3).map((v) => m.pos.slice(v * 3, v * 3 + 3)),
        u = b.map((v, r) => v - a[r]),
        w = c.map((v, r) => v - a[r]);
      area += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
    }
    const [q] =
      idx.length <= 36
        ? [new Uint32Array(idx)]
        : MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(idx), pos, 3, at, 3, [0.05, 0.05, 0.05], null, 36, err, [
            'Permissive',
            'ErrorAbsolute',
          ]);
    return { idx: Array.from(q), area };
  });
  // the biggest surfaces first, for the triangles they cost
  list.sort((a, b) => b.area / b.idx.length ** 0.5 - a.area / a.idx.length ** 0.5);
  const idx: number[] = [];
  for (const q of list) if (idx.length + q.idx.length <= want * 3) idx.push(...q.idx);
  return compact({ ...m, idx });
}
const meshes = (d: Document) =>
  d
    .getRoot()
    .listNodes()
    .filter((n) => n.getMesh());
const kb = (f: string) => `${(statSync(f).size / 1024).toFixed(0)} KB`;

/** things that are put together from boards, tiles and cloth: how many triangles each may keep */
const BUILT: Record<string, number> = {
  home: 3000,
  vihara: 2400,
  sala: 1300,
  school: 1300,
  stage: 1300,
  stall: 1100,
  hut: 400,
  bridge: 720,
  gate: 300,
  coop: 500,
  cart: 500,
  altar: 900,
  fence: 160,
  bench: 60,
  boat: 200,
  mats: 200,
};
async function scenery(name: string, want: (n: string, t: number) => [number, number]) {
  const d = await files.read(`public/models/${name}.glb`),
    prims: PrimDef[] = [],
    lines: string[] = [];
  for (const n of meshes(d)) {
    const mat = n.getMesh()!.listPrimitives()[0].getMaterial()!,
      tex = mat.getBaseColorTexture();
    const a = read(n),
      board = name === 'kit' && /near$/.test(n.getName()) ? BUILT[n.getName().split(/__|:/)[0]] : 0,
      house = name === 'home' && /^(base|roof|wall)/.test(n.getName()),
      b = tex
        ? a
        : board || house
          ? built(a, board || tris(a) * 0.5, 0.03, n.getName().startsWith('home'))
          : thin(a, ...want(n.getName(), tris(a)));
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
