import { Document, Logger, NodeIO, type Node as GNode, type Accessor } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import type { Mesh } from './mesh';
import type { V3 } from './sdf';

export interface MatDef {
  name: string;
  rough?: number;
  png?: Uint8Array;
  doubleSided?: boolean;
  emissive?: V3;
  metal?: number;
}
export interface PrimDef {
  mesh: Mesh;
  mat: MatDef;
  name: string;
  morphNames?: readonly string[];
}
export async function io() {
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  return new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
}

export interface ClipTrack {
  node: string;
  path: 'rotation' | 'translation';
  times: Float32Array;
  values: Float32Array;
}
export async function writeGlb(
  file: string,
  prims: PrimDef[],
  rig?: { bones: [string, string | null][]; J: Record<string, V3> },
  clips: { name: string; tracks: ClipTrack[] }[] = [],
  compress = true,
) {
  const doc = new Document().setLogger(new Logger(Logger.Verbosity.ERROR)),
    buf = doc.createBuffer(),
    scene = doc.createScene('scene');
  doc.getRoot().getAsset().generator = 'Khmer Play sculpting tools';
  doc.getRoot().getAsset().copyright = 'Original artwork for Khmer Play: New Year';
  const acc = (
    name: string,
    type: 'VEC2' | 'VEC3' | 'VEC4' | 'SCALAR' | 'MAT4',
    a: Float32Array | Uint32Array | Uint16Array,
  ): Accessor =>
    doc
      .createAccessor(name)
      .setType(type)
      .setArray(a as Float32Array<ArrayBuffer>)
      .setBuffer(buf);
  const nodes: Record<string, GNode> = {};
  let skinRef: ReturnType<Document['createSkin']> | null = null;
  if (rig) {
    skinRef = doc.createSkin('rig');
    const ibm = new Float32Array(rig.bones.length * 16);
    rig.bones.forEach(([n, p], i) => {
      const w = rig.J[n],
        pw = p ? rig.J[p] : [0, 0, 0];
      const nd = (nodes[n] = doc.createNode(n).setTranslation([w[0] - pw[0], w[1] - pw[1], w[2] - pw[2]]));
      if (p) nodes[p].addChild(nd);
      else scene.addChild(nd);
      skinRef!.addJoint(nd);
      ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -w[0], -w[1], -w[2], 1], i * 16);
    });
    skinRef.setInverseBindMatrices(acc('ibm', 'MAT4', ibm)).setSkeleton(nodes[rig.bones[0][0]]);
  }
  for (const { mesh: m, mat, name, morphNames } of prims) {
    if (!m.idx.length) continue;
    const material = doc
      .createMaterial(mat.name)
      .setRoughnessFactor(mat.rough ?? 0.9)
      .setMetallicFactor(mat.metal ?? 0)
      .setDoubleSided(!!mat.doubleSided);
    if (mat.emissive) material.setEmissiveFactor(mat.emissive);
    if (mat.png)
      material.setBaseColorTexture(
        doc
          .createTexture(mat.name)
          .setImage(mat.png as Uint8Array<ArrayBuffer>)
          .setMimeType('image/png'),
      );
    const n = m.pos.length / 3,
      p = doc
        .createPrimitive()
        .setMaterial(material)
        .setIndices(acc('i', 'SCALAR', n < 65536 ? new Uint16Array(m.idx) : new Uint32Array(m.idx)))
        .setAttribute('POSITION', acc('p', 'VEC3', new Float32Array(m.pos)))
        .setAttribute('NORMAL', acc('n', 'VEC3', new Float32Array(m.nor)))
        .setAttribute('COLOR_0', acc('c', 'VEC4', new Float32Array(m.col.map((v) => Math.max(0, Math.min(1, v))))));
    if (mat.png) p.setAttribute('TEXCOORD_0', acc('uv', 'VEC2', new Float32Array(m.uv)));
    if (rig)
      p.setAttribute('JOINTS_0', acc('j', 'VEC4', new Uint16Array(m.joints))).setAttribute(
        'WEIGHTS_0',
        acc('w', 'VEC4', new Float32Array(m.weights)),
      );
    const mesh = doc.createMesh(name).addPrimitive(p);
    if (m.morphs && morphNames) {
      m.morphs.forEach((t, i) =>
        p.addTarget(doc.createPrimitiveTarget(morphNames[i]).setAttribute('POSITION', acc('m', 'VEC3', new Float32Array(t)))),
      );
      mesh.setWeights(morphNames.map(() => 0)).setExtras({ targetNames: [...morphNames] });
    }
    const nd = doc.createNode(name).setMesh(mesh);
    if (skinRef) nd.setSkin(skinRef);
    scene.addChild(nd);
  }
  for (const c of clips) {
    const an = doc.createAnimation(c.name);
    for (const t of c.tracks) {
      const s = doc
        .createAnimationSampler()
        .setInput(acc('t', 'SCALAR', t.times))
        .setOutput(acc('v', t.path === 'rotation' ? 'VEC4' : 'VEC3', t.values))
        .setInterpolation('LINEAR');
      an.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(nodes[t.node]).setTargetPath(t.path).setSampler(s));
    }
  }
  await MeshoptEncoder.ready;
  if (compress) {
    await doc.transform(
      reorder({ encoder: MeshoptEncoder }),
      quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeColor: 12, quantizeTexcoord: 12, quantizeWeight: 8 }),
    );
    doc
      .createExtension(EXTMeshoptCompression)
      .setRequired(true)
      .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  }
  await (await io()).write(file, doc);
}
