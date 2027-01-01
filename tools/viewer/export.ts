import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { deinterleaveGeometry } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Actor } from '../../src/scene/actor';
import { loadGlb } from '../../src/scene/assets';
import { CLIPS, type ClipName, strideFor } from '../../src/scene/clips';

const FPS = 30;
/** Plays every pose clip through the real rig (IK, hair and sash included) and writes the result as glTF keyframes. */
async function bake(id: string): Promise<{ b64: string; clips: number }> {
  const a = new Actor(await loadGlb(id), id),
    bones = Object.values(a.rig.bones),
    clips: THREE.AnimationClip[] = [],
    scene = new THREE.Scene();
  scene.add(a.group);
  const record = (name: string, dur: number, begin: () => void, step: (dt: number) => void, warm: number) => {
    begin();
    for (let t = 0; t < warm; t += 1 / FPS) step(1 / FPS);
    const n = Math.max(2, Math.round(dur * FPS) + 1),
      times = Float32Array.from({ length: n }, (_, i) => (i * dur) / (n - 1)),
      rot = bones.map(() => new Float32Array(n * 4)),
      pos = bones.map(() => new Float32Array(n * 3));
    for (let f = 0; f < n; f++) {
      step(f ? dur / (n - 1) : 0);
      bones.forEach((b, i) => {
        b.quaternion.toArray(rot[i], f * 4);
        b.position.toArray(pos[i], f * 3);
      });
    }
    const moves = (v: Float32Array, k: number) => v.some((x, i) => Math.abs(x - v[i % k]) > 1e-4);
    const tracks: THREE.KeyframeTrack[] = [];
    bones.forEach((b, i) => {
      const r = moves(rot[i], 4) ? [times, rot[i]] : [times.slice(0, 1), rot[i].slice(0, 4)];
      tracks.push(new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, r[0] as never, r[1] as never));
      if (moves(pos[i], 3)) tracks.push(new THREE.VectorKeyframeTrack(`${b.name}.position`, times as never, pos[i] as never));
    });
    clips.push(new THREE.AnimationClip(name, dur, tracks));
  };
  for (const name of Object.keys(CLIPS) as ClipName[]) {
    const c = CLIPS[name];
    record(
      name,
      c.dur,
      () => a.teleport(0, 0, 0).play(name, { fade: 0, restart: true, at: 0 }),
      (dt) => a.update(dt),
      c.loop ? c.dur : 0,
    );
  }
  for (const [name, speed, sneak] of [
    ['walk', 1.3, 0],
    ['run', 4, 0],
    ['tiptoe', 1.1, 1],
  ] as const)
    record(
      name,
      strideFor(speed) / speed,
      () => {
        a.teleport(0, 0, 0);
        a.sneak = sneak;
        a.walk(0);
      },
      (dt) => {
        a.pos.z += speed * dt;
        a.update(dt);
      },
      1.5,
    );
  a.teleport(0, 0, 0).play('idle', { fade: 0, restart: true, at: 0 });
  a.sneak = 0;
  a.update(0);
  a.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry = m.geometry.clone();
    deinterleaveGeometry(m.geometry);
  });
  const buf = (await new GLTFExporter().parseAsync(a.group, {
    binary: true,
    animations: clips,
    onlyVisible: false,
  })) as ArrayBuffer;
  const u = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return { b64: btoa(s), clips: clips.length };
}
Object.assign(window, { bake, done: true });
