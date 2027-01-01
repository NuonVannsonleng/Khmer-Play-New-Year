import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadGlb } from '../../src/scene/assets';
import { Actor } from '../../src/scene/actor';
import { CLIPS, type ClipName } from '../../src/scene/clips';
// ?set=clip:id:time:yaw,... laid out in a grid
const P = new URLSearchParams(location.search),
  set = P.get('set')!.split(','),
  cols = Number(P.get('cols') ?? 6),
  gap = Number(P.get('gap') ?? 1.35);
const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
R.setSize(innerWidth, innerHeight);
R.shadowMap.enabled = true;
R.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(R.domElement);
const S = new THREE.Scene();
S.background = new THREE.Color('#f2dcc6');
S.environment = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), 0.04).texture;
S.environmentIntensity = 0.4;
const sun = new THREE.DirectionalLight('#fff0d8', 2.4);
sun.position.set(3, 6, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
const sc = sun.shadow.camera;
sc.left = -9;
sc.right = 9;
sc.top = 9;
sc.bottom = -9;
sun.shadow.normalBias = 0.015;
S.add(sun, new THREE.HemisphereLight('#fff6ea', '#c98f63', 1.1));
const rows = Math.ceil(set.length / cols),
  cam = new THREE.OrthographicCamera();
const rowH = 2.1,
  H = rows * rowH,
  W = cols * gap,
  asp = innerWidth / innerHeight,
  half = Math.max(H / 2, W / 2 / asp);
cam.left = -half * asp;
cam.right = half * asp;
cam.top = half;
cam.bottom = -half;
cam.near = -20;
cam.far = 50;
cam.updateProjectionMatrix();
cam.position.set(0, 0, 10);
cam.lookAt(0, 0, 0);
const fl = new THREE.MeshStandardMaterial({ color: '#eecfb2', roughness: 1 });
for (let i = 0; i < set.length; i++) {
  const [cn, id, t, yaw, sp] = set[i].split(':'),
    g = await loadGlb(id || 'dara'),
    A = new Actor(g, id || 'dara');
  const row = Math.floor(i / cols),
    x = ((i % cols) - (cols - 1) / 2) * gap,
    y = (rows / 2 - row) * rowH - rowH + 0.12;
  A.group.position.set(x, y, 0);
  A.yaw = (Number(yaw || 0) * Math.PI) / 180;
  A.mood = cn === 'cheer' ? 'laugh' : 'grin';
  S.add(A.group);
  const f = new THREE.Mesh(new THREE.BoxGeometry(gap * 0.96, 0.02, 1.4), fl);
  f.position.set(x, y - 0.01, 0);
  f.receiveShadow = true;
  S.add(f);
  const T = Number(t || 0);
  if (cn === 'walk') {
    A.walk(0);
    const v = Number(sp || 3);
    const dir = new THREE.Vector3(Math.sin(A.yaw), 0, Math.cos(A.yaw));
    for (let k = 0; k < 60 + T * 60; k++) {
      A.group.position.addScaledVector(dir, v / 60);
      A.update(1 / 60);
    }
    A.group.position.set(x, y, 0);
  } else {
    A.play(cn as ClipName, { fade: 0, at: 0, restart: true });
    A.breathing = 0;
    for (let k = 0; k < Math.round(T * 60); k++) A.update(1 / 60);
    A.update(0.0001);
  }
  void CLIPS;
}
R.render(S, cam);
(window as unknown as { done: boolean }).done = true;
