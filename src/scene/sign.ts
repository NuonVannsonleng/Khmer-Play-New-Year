import * as THREE from 'three';
import { ARCH } from '@/village/map';
import { bamboo, mesh, paint } from './festkit';
import { v3 } from './view';

/** The New Year sign over the lane: painted cloth between two bamboo posts, hung with marigolds. */
export function newYearSign() {
  const g = new THREE.Group(),
    W = ARCH.half,
    c = document.createElement('canvas');
  c.width = 1536;
  c.height = 384;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const draw = () => {
    const x = c.getContext('2d')!,
      w = c.width,
      h = c.height;
    x.fillStyle = '#b5292b';
    x.fillRect(0, 0, w, h);
    x.strokeStyle = '#f1c75b';
    x.lineWidth = 10;
    x.strokeRect(20, 20, w - 40, h - 40);
    x.lineWidth = 3;
    x.strokeRect(38, 38, w - 76, h - 76);
    // a row of lotus petals along the lower hem
    x.fillStyle = '#f1c75b';
    for (let i = 0; i < 31; i++) {
      const X = 66 + i * 46.8;
      x.beginPath();
      x.moveTo(X - 14, h - 42);
      x.quadraticCurveTo(X - 12, h - 66, X, h - 76);
      x.quadraticCurveTo(X + 12, h - 66, X + 14, h - 42);
      x.fill();
    }
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#ffe9a8';
    x.font = '700 112px "Kantumruy Pro", sans-serif';
    x.fillText('រីករាយបុណ្យចូលឆ្នាំថ្មី', w / 2, 128);
    x.fillStyle = '#fffaf0';
    x.font = '700 84px "Outfit Variable", sans-serif';
    x.fillText('Happy Khmer New Year', w / 2, 252);
    t.needsUpdate = true;
  };
  draw();
  void Promise.all([
    document.fonts.load('700 84px "Outfit Variable"', 'Happy'),
    document.fonts.load('700 112px "Kantumruy Pro"', 'រីករាយ'),
  ])
    .then(draw)
    .catch(() => {});
  const cloth = new THREE.MeshStandardMaterial({
      map: t,
      roughness: 0.9,
      emissive: '#ffffff',
      emissiveMap: t,
      emissiveIntensity: 0.25,
    }),
    front = mesh(new THREE.PlaneGeometry(W * 2 - 0.3, (W * 2 - 0.3) / 4), cloth, 0, 3.05, 0.03),
    back = mesh(new THREE.PlaneGeometry(W * 2 - 0.3, (W * 2 - 0.3) / 4), cloth, 0, 3.05, -0.03);
  back.rotation.y = Math.PI;
  const top = 3.05 + (W * 2 - 0.3) / 8 + 0.08;
  g.add(
    front,
    back,
    bamboo(v3(-W, 0, 0), v3(-W, top + 0.5, 0), 0.06),
    bamboo(v3(W, 0, 0), v3(W, top + 0.5, 0), 0.06),
    bamboo(v3(-W - 0.35, top, 0), v3(W + 0.35, top, 0), 0.045),
    bamboo(v3(-W - 0.2, top - (W * 2 - 0.3) / 4 - 0.14, 0), v3(W + 0.2, top - (W * 2 - 0.3) / 4 - 0.14, 0), 0.03),
  );
  // marigolds strung in loops, and hanging at each post
  const spots: [number, number][] = [],
    low = top - (W * 2 - 0.3) / 4 - 0.16;
  for (let k = 0; k < 4; k++)
    for (let i = 0; i <= 11; i++) {
      const u = i / 11;
      spots.push([-W + ((k + u) * W) / 2, low - Math.sin(u * Math.PI) * 0.3]);
    }
  for (const s of [-1, 1]) for (let i = 0; i < 13; i++) spots.push([s * (W - 0.02), low - i * 0.085]);
  const m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.052, 1), paint('#ffffff', 0.9), spots.length),
    o = new THREE.Object3D(),
    col = new THREE.Color();
  spots.forEach(([x, y], i) => {
    o.position.set(x, y, 0.07);
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
    m.setColorAt(i, col.set(i % 3 ? '#f6a21c' : '#fff1c9'));
  });
  m.castShadow = true;
  g.add(m);
  g.position.set(ARCH.x, 0, ARCH.z);
  return g;
}
