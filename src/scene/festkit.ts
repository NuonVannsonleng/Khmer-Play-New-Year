import * as THREE from 'three';
import type { Actor } from './actor';
import { P, type Pose } from './pose';
import { redWeave } from './props';
import { damp, v3 } from './view';

const mat = (color: string, roughness = 0.85, more: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, ...more });
export const mesh = (g: THREE.BufferGeometry, m: THREE.Material | string, x = 0, y = 0, z = 0) => {
  const o = new THREE.Mesh(g, typeof m === 'string' ? mat(m) : m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = true;
  return o;
};
export const paint = mat;
/** A bamboo pole between two points, with its joints. */
export function bamboo(a: THREE.Vector3, b: THREE.Vector3, r = 0.035) {
  const g = new THREE.Group(),
    L = a.distanceTo(b),
    m = mat('#b9953f', 0.6),
    k = mat('#7f6427', 0.7);
  g.add(mesh(new THREE.CylinderGeometry(r * 0.92, r, L, 12), m));
  for (let y = -L / 2 + 0.28; y < L / 2; y += 0.36)
    g.add(mesh(new THREE.CylinderGeometry(r * 1.13, r * 1.13, 0.022, 12), k, 0, y));
  g.position.lerpVectors(a, b, 0.5);
  g.quaternion.setFromUnitVectors(v3(0, 1, 0), b.clone().sub(a).normalize());
  return g;
}
/** Small things thrown into the air: water, powder, shards. */
export class Bits {
  readonly mesh: THREE.InstancedMesh;
  private p: { at: THREE.Vector3; v: THREE.Vector3; t: number; s: number }[];
  private i = 0;
  private o = new THREE.Object3D();
  constructor(
    n: number,
    geo: THREE.BufferGeometry,
    m: THREE.Material,
    private life = 0.9,
    private fall = 9,
  ) {
    this.mesh = new THREE.InstancedMesh(geo, m, n);
    this.mesh.frustumCulled = false;
    this.p = Array.from({ length: n }, () => ({ at: v3(0, -9, 0), v: v3(), t: 9, s: 1 }));
    this.update(0);
  }
  burst(at: THREE.Vector3, n: number, dir: THREE.Vector3, spread: number, size = 1) {
    for (let k = 0; k < n; k++) {
      const d = this.p[this.i++ % this.p.length];
      d.at.copy(at);
      d.v.set(
        dir.x + (Math.random() - 0.5) * spread,
        dir.y + Math.random() * spread * 0.6,
        dir.z + (Math.random() - 0.5) * spread,
      );
      d.t = 0;
      d.s = size * (0.6 + Math.random() * 0.8);
    }
  }
  update(dt: number) {
    this.p.forEach((d, i) => {
      d.t += dt;
      const on = d.t < this.life;
      if (on) {
        d.v.y -= this.fall * dt;
        d.at.addScaledVector(d.v, dt);
        if (d.at.y < 0.02) {
          d.at.y = 0.02;
          d.v.multiplyScalar(0.3);
          d.v.y = 0;
        }
      }
      this.o.position.copy(d.at);
      this.o.rotation.set(d.t * 7 + i, d.t * 5, i);
      this.o.scale.setScalar(on ? d.s * Math.min(1, (this.life - d.t) * 4) : 0);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(i, this.o.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
/** A hand aim that fades in and out. Position is in the character's own space. */
export class Reach {
  readonly L = { pos: v3(), weight: 0 };
  readonly R = { pos: v3(), weight: 0 };
  constructor(private a: Actor) {
    a.goals.L = this.L;
    a.goals.R = this.R;
  }
  to(s: 'L' | 'R', x: number, y: number, z: number, w: number, dt: number, rate = 12) {
    const g = this[s],
      k = damp(rate, dt);
    if (g.weight < 0.02) g.pos.set(x, y, z);
    else g.pos.lerp(v3(x, y, z), k);
    g.weight += (w - g.weight) * k;
  }
  /** towards a point in the world */
  world(s: 'L' | 'R', at: THREE.Vector3, w: number, dt: number, rate = 14) {
    const l = this.a.toLocal(at, v3());
    this.to(s, l.x, l.y, l.z, w, dt, rate);
  }
  rest(dt: number) {
    const k = damp(10, dt);
    this.L.weight -= this.L.weight * k;
    this.R.weight -= this.R.weight * k;
  }
}
/** The soft open-handed turn of a circle dance, laid over walking. */
export function dance(p: Pose, t: number, amount: number) {
  const s = Math.sin(t * 3),
    c = Math.cos(t * 3),
    k = amount;
  const to = (i: number, v: number) => (p[i] += (v - p[i]) * k);
  to(P.lh, 0.3);
  to(P.lh + 1, 1.08 + 0.13 * s);
  to(P.lh + 2, 0.3 + 0.05 * c);
  to(P.rh, -0.3);
  to(P.rh + 1, 1.08 - 0.13 * s);
  to(P.rh + 2, 0.3 - 0.05 * c);
  p[P.hip] += 0.022 * s * k;
  p[P.hd + 2] += 4 * s * k;
}
/** A red plastic stool, the kind at every Cambodian party. */
export function stool(color = '#c8352f') {
  const g = new THREE.Group(),
    m = mat(color, 0.45);
  g.add(mesh(new THREE.CylinderGeometry(0.2, 0.215, 0.05, 28), m, 0, 0.42));
  g.add(mesh(new THREE.TorusGeometry(0.06, 0.012, 8, 20).rotateX(Math.PI / 2), mat('#8f211d', 0.5), 0, 0.446));
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) * (Math.PI / 2),
      l = mesh(new THREE.BoxGeometry(0.085, 0.42, 0.032), m, Math.sin(a) * 0.185, 0.21, Math.cos(a) * 0.185);
    l.rotation.set(0, a, 0);
    l.rotateX(0.12);
    g.add(l);
  }
  g.add(mesh(new THREE.TorusGeometry(0.19, 0.014, 8, 28).rotateX(Math.PI / 2), m, 0, 0.16));
  return g;
}
/** Folded krama tied round the eyes. */
export function blindfold() {
  const g = new THREE.Group(),
    m = new THREE.MeshStandardMaterial({ map: redWeave(), roughness: 0.95, side: THREE.DoubleSide });
  g.add(mesh(new THREE.CylinderGeometry(0.121, 0.117, 0.066, 30, 1, true), m));
  const knot = mesh(new THREE.SphereGeometry(0.03, 12, 10), m, 0, 0, -0.125);
  knot.scale.set(1.2, 0.9, 0.7);
  g.add(knot);
  for (const s of [-1, 1]) {
    const t = mesh(new THREE.PlaneGeometry(0.045, 0.16).translate(0, -0.08, 0), m, s * 0.02, 0, -0.14);
    t.rotation.set(0.25, 0, s * 0.3);
    g.add(t);
  }
  return g;
}
/** A number on a card above someone's head. */
export function badge(text: string, color = '#1f3a5f') {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const x = c.getContext('2d')!;
  x.fillStyle = color;
  x.beginPath();
  x.arc(48, 48, 44, 0, 7);
  x.fill();
  x.lineWidth = 6;
  x.strokeStyle = '#fff';
  x.stroke();
  x.fillStyle = '#fff';
  x.font = '700 58px "Outfit Variable", sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, 48, 52);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, toneMapped: false }));
  s.scale.setScalar(0.3);
  s.userData.tex = t;
  return s;
}
export function dropBadge(s: THREE.Sprite) {
  (s.userData.tex as THREE.Texture).dispose();
  s.material.dispose();
  s.removeFromParent();
}
/** Everyone not playing: a loose half circle that claps along. */
export function bystanders(list: Actor[], at: [number, number][], look: THREE.Vector3) {
  list.forEach((a, i) => {
    const [x, z] = at[i % at.length];
    a.teleport(x, z, Math.atan2(look.x - x, look.z - z)).play(i % 2 ? 'clapLoop' : 'idle', { fade: 0 });
    a.mood = 'grin';
    a.lookAt = look;
  });
}
/** A bucket of water on a low crate. */
export function bucket() {
  const g = new THREE.Group(),
    m = paint('#2f6fb3', 0.5, { side: THREE.DoubleSide });
  g.add(mesh(new THREE.CylinderGeometry(0.26, 0.2, 0.34, 32, 1, true), m, 0, 0.5));
  g.add(mesh(new THREE.TorusGeometry(0.262, 0.014, 8, 36).rotateX(Math.PI / 2), m, 0, 0.67));
  const w = mesh(new THREE.CircleGeometry(0.245, 32).rotateX(-Math.PI / 2), paint('#4f9fc4', 0.08), 0, 0.63);
  g.add(w);
  const crate = paint('#8a5a33');
  g.add(mesh(new THREE.BoxGeometry(0.62, 0.05, 0.62), crate, 0, 0.305));
  for (const x of [-0.26, 0.26])
    for (const z of [-0.26, 0.26]) g.add(mesh(new THREE.BoxGeometry(0.06, 0.28, 0.06), crate, x, 0.14, z));
  return g;
}
/** A leafy branch. */
export function branch() {
  const g = new THREE.Group(),
    leaf = new THREE.Shape();
  leaf.moveTo(0, 0);
  leaf.quadraticCurveTo(0.06, 0.08, 0, 0.22);
  leaf.quadraticCurveTo(-0.06, 0.08, 0, 0);
  const geo = new THREE.ShapeGeometry(leaf, 6),
    m = [paint('#3f8f3a', 0.7, { side: THREE.DoubleSide }), paint('#68ad45', 0.7, { side: THREE.DoubleSide })];
  g.add(mesh(new THREE.CylinderGeometry(0.009, 0.015, 0.62, 8), '#7a4a2a', 0, 0.1));
  for (let i = 0; i < 17; i++) {
    const l = mesh(geo, m[i % 2], 0, 0.02 + i * 0.023);
    l.rotation.set(0.6 + (i % 3) * 0.2, i * 2.4, 0, 'YXZ');
    g.add(l);
  }
  return g;
}
export function clayPot() {
  const pts = [
      [0.001, 0],
      [0.09, 0.01],
      [0.17, 0.08],
      [0.19, 0.16],
      [0.16, 0.25],
      [0.085, 0.31],
      [0.085, 0.34],
      [0.12, 0.37],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
    g = new THREE.Group(),
    m = paint('#b5623a', 0.8, { side: THREE.DoubleSide });
  g.add(mesh(new THREE.LatheGeometry(pts, 36), m, 0, -0.37));
  for (const y of [-0.24, -0.16])
    g.add(mesh(new THREE.TorusGeometry(y < -0.2 ? 0.187 : 0.182, 0.006, 6, 40).rotateX(Math.PI / 2), paint('#f2e2c4'), 0, y));
  return g;
}
/** A woven rice sack from the feet to the waist, gathered where the hands hold it. */
function sackGeo() {
  const pts = [
    [0.001, 0.005],
    [0.24, 0.01],
    [0.285, 0.06],
    [0.3, 0.3],
    [0.295, 0.6],
    [0.262, 0.82],
    [0.268, 0.92],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(pts, 40),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)),
      y = p.getY(i),
      k = 1 + 0.045 * Math.sin(a * 7 + y * 5) * (0.3 + y) + 0.03 * Math.sin(a * 3 - y * 9);
    p.setXYZ(i, p.getX(i) * k, y, p.getZ(i) * k * 0.98);
  }
  g.computeVertexNormals();
  return g;
}
function sackMap() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#d9c9a1';
  x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 256; i += 4) {
    x.fillStyle = `rgba(120,90,45,${0.1 + ((i * 7) % 5) * 0.02})`;
    x.fillRect(i, 0, 1.6, 256);
    x.fillRect(0, i, 256, 1.6);
  }
  x.fillStyle = '#b5362f';
  x.fillRect(0, 150, 256, 8);
  x.fillRect(0, 164, 256, 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(2, 1);
  return t;
}
export function sack() {
  return mesh(sackGeo(), new THREE.MeshStandardMaterial({ map: sackMap(), roughness: 0.95, side: THREE.DoubleSide }));
}
