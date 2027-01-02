import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Small things made in code: every part is coloured corner by corner, so a whole object is one mesh with one material. */
const plain = (g: THREE.BufferGeometry) => {
  const q = g.index ? g.toNonIndexed() : g.clone();
  for (const n of Object.keys(q.attributes)) if (n !== 'position' && n !== 'normal') q.deleteAttribute(n);
  return q;
};
/** One colour, or a gradient from the bottom up. */
export function col(g: THREE.BufferGeometry, c: string, c2?: string) {
  const q = plain(g),
    A = new THREE.Color(c),
    B = new THREE.Color(c2 ?? c),
    at = q.getAttribute('position'),
    out = new Float32Array(at.count * 3),
    box = new THREE.Box3().setFromBufferAttribute(at as THREE.BufferAttribute),
    t = new THREE.Color();
  for (let i = 0; i < at.count; i++) {
    t.lerpColors(A, B, (at.getY(i) - box.min.y) / Math.max(1e-4, box.max.y - box.min.y));
    out.set([t.r, t.g, t.b], i * 3);
  }
  q.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return q;
}
/** Woven squares. `across` is how many squares lie side by side in the geometry's own order. */
export function checks(g: THREE.BufferGeometry, across: number, c: string, light = '#fbf4ea', wide = 2) {
  const q = plain(g),
    A = new THREE.Color(light),
    B = new THREE.Color(c),
    n = q.getAttribute('position').count,
    out = new Float32Array(n * 3),
    t = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const s = Math.floor(i / 6),
      k = (Math.floor((s % across) / wide) % 2) + (Math.floor(Math.floor(s / across) / wide) % 2);
    t.lerpColors(A, B, k / 2);
    out.set([t.r, t.g, t.b], i * 3);
  }
  q.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return q;
}
export function join(g: THREE.BufferGeometry[]) {
  const out = mergeGeometries(g)!;
  g.forEach((q) => q.dispose());
  return out;
}
/** A flat five-pointed star with a little thickness, standing up and facing forward. */
export function star(r: number, thick: number) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2,
      q = i % 2 ? r * 0.45 : r;
    s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * q, Math.cos(a) * q);
  }
  return new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }).translate(0, 0, -thick / 2);
}
