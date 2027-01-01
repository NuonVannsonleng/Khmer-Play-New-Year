import * as THREE from 'three';
import { loadGlb } from '../../src/scene/assets';
import { Actor } from '../../src/scene/actor';
import { World } from '../../src/scene/world';
import { Chhoung } from '../../src/scene/props';
import type { ClipName } from '../../src/scene/clips';
const P = new URLSearchParams(location.search),
  num = (k: string, d: string) => (P.get(k) ?? d).split(',').map(Number);
const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
R.setSize(innerWidth, innerHeight);
R.shadowMap.enabled = true;
R.shadowMap.type = THREE.PCFSoftShadowMap;
R.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(R.domElement);
const S = new THREE.Scene(),
  W = new World(S, R, 'high');
await W.load();
if (P.get('night')) W.setNight(true, true);
const [cx, cy, cz] = num('cam', '0,2.15,8.6'),
  [tx, ty, tz] = num('at', '0,1.05,0');
const cam = new THREE.PerspectiveCamera(Number(P.get('fov') ?? 36), innerWidth / innerHeight, 0.1, 200);
cam.position.set(cx, cy, cz);
cam.lookAt(tx, ty, tz);
const cast: [string, number, number, number, ClipName, number, string][] = [
  ['vannak', -3.6, -0.9, 75, 'idleRith', 0, 'grin'],
  ['dara', -2.7, 0.9, 88, 'toss', 0.3, 'laugh'],
  ['sreypov', 2.5, 0.9, -80, 'ready', 0.4, 'grin'],
  ['rith', 3.5, -0.9, -75, 'idleRith', 0, 'laugh'],
];
for (const [id, x, z, y, c, t, mood] of cast) {
  const A = new Actor(await loadGlb(id), id);
  A.teleport(x, z, (y * Math.PI) / 180);
  A.mood = mood as 'grin';
  A.play(c, { fade: 0, at: 0, restart: true });
  S.add(A.group);
  A.lookAt = new THREE.Vector3(0, 1.9, 0.5);
  for (let k = 0; k < Math.max(1, t * 60); k++) A.update(1 / 60);
}
const b = new Chhoung();
b.vel.set(6, 1, 0);
S.add(b.group);
for (let i = 0; i < 40; i++) {
  b.pos.set(-0.9 + i * 0.03, 1.9, 0.9);
  b.update(1 / 60, W.wind);
}
W.update(0.5);
const t0 = performance.now();
R.render(S, cam);
R.getContext().finish();
console.log('calls', R.info.render.calls, 'tris', R.info.render.triangles, 'ms', (performance.now() - t0).toFixed(1));
(window as unknown as { done: boolean }).done = true;
