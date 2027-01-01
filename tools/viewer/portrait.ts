import * as THREE from 'three';
import { loadGlb } from '../../src/scene/assets';
import { Actor } from '../../src/scene/actor';
import { World } from '../../src/scene/world';
const id = new URLSearchParams(location.search).get('id') ?? 'dara',
  R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
R.setSize(innerWidth, innerHeight);
R.shadowMap.enabled = true;
R.shadowMap.type = THREE.PCFSoftShadowMap;
R.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(R.domElement);
const S = new THREE.Scene(),
  W = new World(S, R, 'high');
await W.load();
const A = new Actor(await loadGlb(id), id);
A.teleport(0, 0, 0.32);
A.mood = 'grin';
A.play('idle', { fade: 0, at: 0, restart: true });
S.add(A.group);
for (let i = 0; i < 50; i++) A.update(1 / 60);
const h = A.joint('head', new THREE.Vector3()),
  cam = new THREE.PerspectiveCamera(20, 1, 0.1, 200);
cam.position.set(h.x + 0.05, h.y + 0.12, 1.62);
cam.lookAt(h.x + 0.01, h.y + 0.055, 0);
A.lookAt = cam.position;
for (let i = 0; i < 60; i++) A.update(1 / 60);
W.update(0.5);
R.render(S, cam);
(window as unknown as { done: boolean }).done = true;
