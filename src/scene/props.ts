import * as THREE from 'three';

let indigo: THREE.Texture | null = null,
  red: THREE.Texture | null = null;
/** Woven check drawn from the krama's grid logic. Two tones, one fine accent line, tiled. */
function weave(a: string, b: string, line: string): THREE.Texture {
  const s = 128,
    cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const g = cv.getContext('2d')!;
  g.fillStyle = b;
  g.fillRect(0, 0, s, s);
  g.globalAlpha = 0.52;
  g.fillStyle = a;
  g.fillRect(0, 0, s / 2, s);
  g.fillRect(0, 0, s, s / 2);
  g.globalAlpha = 0.5;
  g.fillRect(0, 0, s / 2, s / 2);
  g.globalAlpha = 0.55;
  g.fillStyle = line;
  g.fillRect(s * 0.73, 0, 5, s);
  g.fillRect(0, s * 0.73, s, 5);
  g.globalAlpha = 0.07;
  g.fillStyle = '#000';
  for (let i = 0; i < s; i += 4) {
    g.fillRect(0, i, s, 2);
    g.fillRect(i, 0, 2, s);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
export const indigoWeave = () => (indigo ??= weave('#1c2c6b', '#e9e6ee', '#101a45'));
export const redWeave = () => (red ??= weave('#bf2f33', '#f5eadd', '#8f2025'));

/** The chhoung: a krama rolled into a ball and knotted, leaving a short tail. The tail is a small verlet cloth strip. */
export class Chhoung {
  readonly group = new THREE.Group();
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  private ball: THREE.Mesh;
  private tail: THREE.Mesh;
  private pts: { p: THREE.Vector3; o: THREE.Vector3 }[][] = [];
  private geo: THREE.BufferGeometry;
  private first = true;
  private mat: THREE.MeshStandardMaterial;
  private q = new THREE.Quaternion();
  spin = 0;
  readonly R = 0.088;
  constructor() {
    this.mat = new THREE.MeshStandardMaterial({ map: indigoWeave(), roughness: 0.95, side: THREE.DoubleSide });
    const g = new THREE.IcosahedronGeometry(this.R, 12).toNonIndexed(),
      P = g.attributes.position,
      uv: number[] = [],
      v = new THREE.Vector3();
    const wrinkle = (n: THREE.Vector3) => {
      const a = Math.atan2(n.y, n.z),
        pinch = Math.max(0, -n.x - 0.35);
      return (
        1 +
        0.045 * Math.sin(a * 7 + n.x * 5) * (0.35 + pinch * 1.6) +
        0.02 * Math.sin(n.x * 11 + a * 3) +
        pinch * pinch * 0.38 -
        0.03 * Math.max(0, Math.sin(a * 2 + n.x * 7)) ** 6
      );
    };
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).normalize();
      const k = wrinkle(v);
      const a = Math.atan2(v.y, v.z);
      uv.push((a / (Math.PI * 2)) * 9, Math.acos(Math.max(-1, Math.min(1, v.x))) * 2.9);
      v.multiplyScalar(this.R * k);
      P.setXYZ(i, v.x, v.y, v.z);
    }
    for (let i = 0; i < uv.length; i += 6) {
      for (const j of [2, 4]) {
        while (uv[i + j] - uv[i] > 4.5) uv[i + j] -= 9;
        while (uv[i] - uv[i + j] > 4.5) uv[i + j] += 9;
      }
    }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const N = g.attributes.normal,
      map = new Map<string, THREE.Vector3>();
    for (let i = 0; i < P.count; i++) {
      const k = `${P.getX(i).toFixed(4)},${P.getY(i).toFixed(4)},${P.getZ(i).toFixed(4)}`;
      const t = map.get(k) ?? new THREE.Vector3();
      t.x += N.getX(i);
      t.y += N.getY(i);
      t.z += N.getZ(i);
      map.set(k, t);
    }
    for (let i = 0; i < P.count; i++) {
      const t = map
        .get(`${P.getX(i).toFixed(4)},${P.getY(i).toFixed(4)},${P.getZ(i).toFixed(4)}`)!
        .clone()
        .normalize();
      N.setXYZ(i, t.x, t.y, t.z);
    }
    this.ball = new THREE.Mesh(g, this.mat);
    const kn = new THREE.Mesh(new THREE.TorusKnotGeometry(0.02, 0.0125, 48, 8, 2, 3), this.mat);
    kn.position.x = -this.R * 1.2;
    kn.scale.set(0.8, 1, 1);
    this.ball.add(kn);
    this.ball.castShadow = kn.castShadow = true;
    this.geo = new THREE.BufferGeometry();
    const S = 6,
      tuv: number[] = [],
      idx: number[] = [];
    for (let t = 0; t < 2; t++) {
      this.pts.push(Array.from({ length: S + 1 }, () => ({ p: new THREE.Vector3(), o: new THREE.Vector3() })));
      for (let i = 0; i <= S; i++) for (const u of [0, 1, 2]) tuv.push(u * 1.4, i * 0.9);
      for (let i = 0; i < S; i++)
        for (const u of [0, 1]) {
          const a = t * (S + 1) * 3 + i * 3 + u;
          idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
        }
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * (S + 1) * 9), 3));
    this.geo.setAttribute('uv', new THREE.Float32BufferAttribute(tuv, 2));
    this.geo.setIndex(idx);
    this.tail = new THREE.Mesh(this.geo, this.mat);
    this.tail.frustumCulled = false;
    this.tail.castShadow = true;
    this.group.add(this.ball, this.tail);
  }
  place(p: THREE.Vector3) {
    this.pos.copy(p);
    this.first = true;
  }
  update(dt: number, wind: THREE.Vector2) {
    const b = this.ball;
    b.position.copy(this.pos);
    const sp = this.vel.length(),
      dir = new THREE.Vector3();
    if (sp > 1) {
      dir.copy(this.vel).divideScalar(sp);
      this.spin += dt * 7;
    } else dir.set(1, 0.35, 0.2).normalize();
    this.q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
    b.quaternion.slerp(this.q, 1 - Math.exp(-16 * dt));
    const knot = new THREE.Vector3(-this.R * 1.32, 0, 0).applyQuaternion(b.quaternion).add(this.pos);
    const A = this.geo.attributes.position as THREE.BufferAttribute,
      L = 0.034,
      h = Math.min(dt, 0.033);
    let o = 0;
    this.pts.forEach((ch, t) => {
      const side = t ? 1 : -1;
      if (this.first)
        ch.forEach((n, i) => {
          n.p.copy(knot).add(new THREE.Vector3(-0.3 * i * L, -i * L, side * i * 0.008));
          n.o.copy(n.p);
        });
      const tmp = new THREE.Vector3();
      for (let i = 1; i < ch.length; i++) {
        const n = ch[i];
        tmp.subVectors(n.p, n.o).multiplyScalar(0.9);
        n.o.copy(n.p);
        n.p.add(tmp);
        n.p.y -= 5 * h * h;
        n.p.x += wind.x * 2 * h * h;
        n.p.z += (wind.y * 2 + side * 3 + Math.sin(this.spin * 2.3 + i + t * 2) * Math.min(sp, 6) * 2.2) * h * h;
      }
      ch[0].p.copy(knot);
      for (let it = 0; it < 4; it++)
        for (let i = 1; i < ch.length; i++) {
          const a = ch[i - 1].p,
            n = ch[i].p;
          tmp.subVectors(n, a);
          const l = tmp.length() || 1;
          n.copy(a).addScaledVector(tmp, L / l);
          if (n.y < 0.012) n.y = 0.012;
          tmp.subVectors(n, this.pos);
          const r = tmp.length();
          if (r < this.R * 1.05) n.copy(this.pos).addScaledVector(tmp, (this.R * 1.05) / (r || 1));
        }
      for (let i = 0; i < ch.length; i++) {
        const w = 0.011 + 0.03 * Math.sin(Math.min(1, i / 4.2) * 1.45),
          pr = ch[Math.max(0, i - 1)].p,
          nx = ch[Math.min(ch.length - 1, i + 1)].p,
          T = new THREE.Vector3().subVectors(nx, pr).normalize(),
          B = new THREE.Vector3().crossVectors(T, new THREE.Vector3(side * 0.4, 0.3, 1)).normalize(),
          N = new THREE.Vector3().crossVectors(B, T);
        const c = ch[i].p;
        A.setXYZ(o++, c.x - B.x * w, c.y - B.y * w, c.z - B.z * w);
        A.setXYZ(o++, c.x + N.x * w * 0.45, c.y + N.y * w * 0.45, c.z + N.z * w * 0.45);
        A.setXYZ(o++, c.x + B.x * w, c.y + B.y * w, c.z + B.z * w);
      }
    });
    this.first = false;
    A.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.geo.dispose();
    this.mat.dispose();
  }
}
/** Flat ring/blob used for landing markers and contact cues. Shape plus colour, never colour alone. */
export function groundRing(inner: number, outer: number, color: string, opacity = 0.9, segs = 48) {
  const g = new THREE.RingGeometry(inner, outer, segs).rotateX(-Math.PI / 2),
    m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false });
  const r = new THREE.Mesh(g, m);
  r.position.y = 0.012;
  r.renderOrder = 2;
  return r;
}
export class Rope {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.BufferGeometry();
  private sides = 7;
  constructor(
    private n: number,
    private r: number,
    color = '#c7a468',
    private strands = 30,
  ) {
    const idx: number[] = [],
      k = this.sides + 1;
    for (let i = 0; i < n; i++)
      for (let s = 0; s < this.sides; s++) {
        const a = i * k + s;
        idx.push(a, a + 1, a + k, a + 1, a + k + 1, a + k);
      }
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * k * 3), 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array((n + 1) * k * 3), 3));
    this.geo.setIndex(idx);
    const c = new THREE.Color(color),
      C = this.geo.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i <= n; i++)
      for (let s = 0; s < k; s++) {
        const t = 0.72 + 0.34 * Math.abs(Math.sin((i / n) * strands * 3.14 + (s / this.sides) * 3.14159 * 2));
        C.setXYZ(i * k + s, c.r * t, c.g * t, c.b * t);
      }
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }
  set(at: (t: number, out: THREE.Vector3) => void) {
    const A = this.geo.attributes.position as THREE.BufferAttribute,
      p = new THREE.Vector3(),
      q = new THREE.Vector3(),
      T = new THREE.Vector3(),
      N = new THREE.Vector3(),
      B = new THREE.Vector3(),
      k = this.sides + 1;
    for (let i = 0; i <= this.n; i++) {
      at(i / this.n, p);
      at(Math.min(1, (i + 1) / this.n), q);
      T.subVectors(q, p);
      if (T.lengthSq() < 1e-10) {
        at(Math.max(0, (i - 1) / this.n), q);
        T.subVectors(p, q);
      }
      T.normalize();
      N.set(0, 1, 0).addScaledVector(T, -T.y);
      if (N.lengthSq() < 1e-4) N.set(1, 0, 0);
      N.normalize();
      B.crossVectors(T, N);
      for (let s = 0; s < k; s++) {
        const a = (s / this.sides) * Math.PI * 2,
          r = this.r * (1 + 0.13 * Math.abs(Math.sin((i / this.n) * this.strands * 3.14 + a)));
        A.setXYZ(
          i * k + s,
          p.x + (B.x * Math.cos(a) + N.x * Math.sin(a)) * r,
          p.y + (B.y * Math.cos(a) + N.y * Math.sin(a)) * r,
          p.z + (B.z * Math.cos(a) + N.z * Math.sin(a)) * r,
        );
      }
    }
    A.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
  dispose() {
    this.mesh.removeFromParent();
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
