import * as THREE from 'three';
import { World } from '../../src/scene/world';
import { PLACES, type PlaceId } from '../../src/village/map';

/** Looks at one place of the map the way a match does, or from any point: ?place=pagoda | ?cam=x,y,z&at=x,y,z */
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
await W.village();
if (P.get('night')) W.setNight(true, true);
const p = PLACES[(P.get('place') ?? 'green') as PlaceId];
if (P.get('place')) W.stand(p.x, p.z);
const [cx, cy, cz] = num('cam', '0,4.2,13.5'),
  [tx, ty, tz] = num('at', '0,1.2,0'),
  cam = new THREE.PerspectiveCamera(Number(P.get('fov') ?? 40), innerWidth / innerHeight, 0.1, 260);
cam.position.set(cx, cy, cz);
cam.lookAt(tx, ty, tz);
if (!P.get('place')) W.focusShadow(tx, tz, 16);
W.update(0.5, cam);
R.render(S, cam);
const t0 = performance.now();
R.render(S, cam);
R.getContext().finish();
console.log(
  location.search,
  'calls',
  R.info.render.calls,
  'tris',
  R.info.render.triangles,
  'ms',
  (performance.now() - t0).toFixed(1),
);
(window as unknown as { done: boolean }).done = true;
