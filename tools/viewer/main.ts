import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadGlb } from '../../src/scene/assets';
import { characterMaterial, eyeMaterial } from '../../src/scene/materials';
const P = new URLSearchParams(location.search),
  ids = (P.get('ids') ?? 'dara').split(','),
  views = (P.get('views') ?? '0').split(',').map(Number),
  zoom = P.get('zoom') ?? 'body';
const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
R.setSize(innerWidth, innerHeight);
R.shadowMap.enabled = true;
R.toneMapping = THREE.ACESFilmicToneMapping;
R.toneMappingExposure = 1.0;
document.body.append(R.domElement);
const S = new THREE.Scene();
S.background = new THREE.Color('#f2dcc6');
S.environment = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), 0.04).texture;
S.environmentIntensity = 0.45;
const sun = new THREE.DirectionalLight('#fff0d8', 2.6);
sun.position.set(2.5, 4, 3.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -4;
sun.shadow.camera.right = 4;
sun.shadow.normalBias = 0.01;
S.add(sun, new THREE.HemisphereLight('#fff6ea', '#c98f63', 1.1));
const fl = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: '#eecfb2', roughness: 1 }));
fl.rotation.x = -Math.PI / 2;
fl.receiveShadow = true;
S.add(fl);
const body = characterMaterial(),
  face = characterMaterial({ face: true }),
  eyes = eyeMaterial();
const turning: THREE.Object3D[] = [];
let i = 0;
const n = ids.length * views.length,
  gap = zoom === 'head' ? 0.42 : 0.95;
for (const id of ids)
  for (const v of views) {
    const g = await loadGlb(id);
    const { clone } = await import('three/examples/jsm/utils/SkeletonUtils.js');
    const o = clone(g.scene);
    const morph = P.get('morph');
    o.traverse((c) => {
      const m = c as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      if (m.name === 'body') m.material = body;
      if (m.name === 'eyes') m.material = eyes;
      if (m.name === 'face') {
        m.material = face;
        if (morph) for (const k of morph.split(',')) m.morphTargetInfluences![m.morphTargetDictionary![k]] = 1;
      }
      if (m.name === 'krama') {
        const t = (m.material as THREE.MeshStandardMaterial).map!;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
      }
    });
    o.position.x = (i - (n - 1) / 2) * gap;
    o.rotation.y = (v * Math.PI) / 180;
    if (P.get('blink')) for (const b of ['lidL', 'lidR']) o.getObjectByName(b)!.rotation.x = 0.95;
    turning.push(o);
    S.add(o);
    i++;
  }
const W = Math.max(n * gap, zoom === 'head' ? 0.5 : 1.9 * (innerWidth / innerHeight)),
  ty = zoom === 'head' ? Number(P.get('y') ?? 1.5) : 0.92,
  cam = new THREE.PerspectiveCamera(18, innerWidth / innerHeight, 0.1, 50);
const hfov = 2 * Math.atan(Math.tan((18 * Math.PI) / 360) * cam.aspect);
cam.position.set(0, ty + 0.05, W / 2 / Math.tan(hfov / 2) + 0.15);
cam.lookAt(0, ty, 0);
R.render(S, cam);
/** One turntable frame: every figure turns on its own spot. */
const spin = (a: number) => {
  turning.forEach((o) => (o.rotation.y = a));
  R.render(S, cam);
};
Object.assign(window, { spin, done: true });
