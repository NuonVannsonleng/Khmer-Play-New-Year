import * as THREE from 'three';

/** How much a device is asked to draw. */
export type Quality = 'high' | 'medium' | 'low';
export interface Tier {
  /** metres within which the detailed models are used; 0 never loads them */ near: number;
  /** how far places are drawn */ far: number;
  /** share of the leaf clusters kept */ leaves: number;
  /** metres within which a leaf has its full shape */ leaf: number;
  shadow: number;
  /** redraw the shadows every n frames */ beat: number;
  grass: number;
  /** reflections of the sky on every surface, the dearest part of each pixel */ env: boolean;
  /** metres beyond which a person is one light model */ person: number;
}
export const TIERS: Record<Quality, Tier> = {
  high: { near: 22, far: 95, leaves: 1, leaf: 13, shadow: 2048, beat: 1, grass: 5200, env: true, person: 13 },
  medium: { near: 0, far: 74, leaves: 0.62, leaf: 7, shadow: 1536, beat: 2, grass: 2400, env: false, person: 9 },
  low: { near: 0, far: 56, leaves: 0.42, leaf: 0, shadow: 1024, beat: 2, grass: 0, env: false, person: 6 },
};

/** Where the camera stands and what it sees, in the coordinates of the map. */
export class Eye {
  x = 0;
  y = 0;
  z = 0;
  /** centre and half-width of the square that has shadows */ sx = 0;
  sz = 0;
  sr = 10;
  private frustum = new THREE.Frustum();
  private m = new THREE.Matrix4();
  private s = new THREE.Sphere();
  aim(camera: THREE.Camera, land: THREE.Vector3, sun: THREE.Vector3, sr: number) {
    camera.updateMatrixWorld();
    this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const e = this.m.elements;
    // the map slides under the camera, so move the view by the same amount
    for (let r = 0; r < 4; r++) e[12 + r] += e[r] * land.x + e[4 + r] * land.y + e[8 + r] * land.z;
    this.frustum.setFromProjectionMatrix(this.m);
    this.x = camera.position.x - land.x;
    this.y = camera.position.y;
    this.z = camera.position.z - land.z;
    this.sx = sun.x - land.x;
    this.sz = sun.z - land.z;
    this.sr = sr;
  }
  sees(x: number, y: number, z: number, r: number) {
    this.s.center.set(x, y, z);
    this.s.radius = r;
    return this.frustum.intersectsSphere(this.s);
  }
  /** could its shadow fall where shadows are drawn? */
  shades(x: number, z: number, r: number) {
    const reach = this.sr + r + 1.5;
    return Math.abs(x - this.sx) < reach && Math.abs(z - this.sz) < reach;
  }
  from(x: number, z: number) {
    return Math.hypot(x - this.x, z - this.z);
  }
}

interface Spot {
  m: THREE.Matrix4;
  x: number;
  y: number;
  z: number;
  r: number;
  /** always drawn, like the hills */ always: boolean;
}
const HIDDEN = 0,
  NEAR = 1,
  LIGHT = 2,
  LIGHT_SHADE = 3;
/** All copies of one thing. Each frame every copy is skipped, drawn in full, or drawn with its light model. */
export class Scatter {
  readonly group = new THREE.Group();
  private state: Uint8Array;
  private near: THREE.InstancedMesh | null = null;
  private light: THREE.InstancedMesh;
  private lightShade: THREE.InstancedMesh;
  private spots: Spot[];
  constructor(
    light: THREE.BufferGeometry,
    private mat: THREE.Material,
    at: { m: THREE.Matrix4; always: boolean }[],
    private cast: boolean,
    private name: string,
  ) {
    light.computeBoundingSphere();
    const b = light.boundingSphere!;
    this.spots = at.map(({ m, always }) => {
      const c = b.center.clone().applyMatrix4(m);
      return { m, always, x: c.x, y: c.y, z: c.z, r: b.radius * m.getMaxScaleOnAxis() };
    });
    this.state = new Uint8Array(at.length).fill(255);
    this.light = this.make(light, false);
    this.lightShade = this.make(light, true);
  }
  private make(g: THREE.BufferGeometry, cast: boolean) {
    const im = new THREE.InstancedMesh(g, this.mat, this.spots.length);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false; // done here, copy by copy
    im.receiveShadow = true;
    im.castShadow = cast;
    im.name = this.name;
    im.count = 0;
    im.visible = false;
    this.group.add(im);
    return im;
  }
  /** The detailed model has arrived. */
  detail(g: THREE.BufferGeometry) {
    if (this.near) return;
    this.near = this.make(g, this.cast);
    this.state.fill(255);
  }
  update(eye: Eye, t: Tier) {
    let changed = false;
    for (let i = 0; i < this.spots.length; i++) {
      const s = this.spots[i],
        d = eye.from(s.x, s.z) - s.r,
        shade = this.cast && eye.shades(s.x, s.z, s.r),
        seen = (s.always || d < t.far) && (shade || eye.sees(s.x, s.y, s.z, s.r)),
        // a little slack, so nothing flickers between its two models
        full = this.near && t.near && d < t.near + (this.state[i] === NEAR ? 1.5 : 0),
        k = !seen ? HIDDEN : full ? NEAR : shade ? LIGHT_SHADE : LIGHT;
      if (k !== this.state[i]) {
        this.state[i] = k;
        changed = true;
      }
    }
    if (!changed) return;
    for (const [im, k] of [
      [this.near, NEAR],
      [this.light, LIGHT],
      [this.lightShade, LIGHT_SHADE],
    ] as const) {
      if (!im) continue;
      let n = 0;
      for (let i = 0; i < this.spots.length; i++) if (this.state[i] === k) im.setMatrixAt(n++, this.spots[i].m);
      im.count = n;
      im.visible = n > 0;
      im.instanceMatrix.needsUpdate = true;
    }
  }
}

/** A big merged model, cut into squares so that only the squares in view are drawn, each with the detail it needs. */
export class Tiles {
  readonly group = new THREE.Group();
  private tiles = new Map<string, { near?: THREE.Mesh; light?: THREE.Mesh; x: number; z: number; r: number; full: boolean }>();
  constructor(private size = 12) {}
  add(mesh: THREE.Mesh, mat: THREE.Material, kind: 'near' | 'light', cast = true) {
    mesh.updateWorldMatrix(true, false);
    const M = mesh.matrixWorld,
      g = mesh.geometry,
      P = g.getAttribute('position'),
      I = g.index!,
      cells = new Map<string, number[]>(),
      v = new THREE.Vector3();
    for (let i = 0; i < I.count; i += 3) {
      const a = I.getX(i),
        b = I.getX(i + 1),
        c = I.getX(i + 2);
      v.set(P.getX(a), P.getY(a), P.getZ(a)).applyMatrix4(M);
      const k = `${Math.round(v.x / this.size)},${Math.round(v.z / this.size)}`;
      let l = cells.get(k);
      if (!l) cells.set(k, (l = []));
      l.push(a, b, c);
    }
    const box = new THREE.Box3();
    for (const [k, list] of cells) {
      const q = new THREE.BufferGeometry();
      for (const [n, a] of Object.entries(g.attributes)) q.setAttribute(n, a);
      q.setIndex(P.count > 65535 ? new THREE.Uint32BufferAttribute(list, 1) : new THREE.Uint16BufferAttribute(list, 1));
      box.makeEmpty();
      for (const i of list) box.expandByPoint(v.set(P.getX(i), P.getY(i), P.getZ(i)));
      q.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(q, mat);
      m.matrixAutoUpdate = false;
      m.matrix.copy(M);
      m.castShadow = cast;
      m.receiveShadow = true;
      m.name = `${mesh.name}-${kind}`;
      const id = `${mesh.name}:${k}`,
        s = q.boundingSphere.clone().applyMatrix4(M);
      let t = this.tiles.get(id);
      if (!t) this.tiles.set(id, (t = { x: s.center.x, z: s.center.z, r: s.radius, full: false }));
      t[kind] = m;
      m.visible = kind === 'light';
      this.group.add(m);
    }
  }
  update(eye: Eye, t: Tier) {
    for (const q of this.tiles.values()) {
      const d = eye.from(q.x, q.z) - q.r * 0.7;
      q.full = !!q.near && t.near > 0 && d < t.near * 0.5 + (q.full ? 1.5 : 0);
      if (q.near) q.near.visible = q.full;
      if (q.light) q.light.visible = !q.full && d < t.far;
    }
  }
}
