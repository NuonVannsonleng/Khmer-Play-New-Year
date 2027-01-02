import * as THREE from 'three';
import { homeMade } from './wear';
import { asset } from '@/url';
import { newYearSign } from './sign';
import { HOUSE } from '@/village/house';
import { GROUPS, type Kind, PATHS, PLACE_LIST, PLACES, SHAPES, type Thing } from '@/village/map';
import { loadGlb } from './assets';
import { type Eye, Scatter, type Tier } from './lod';
import type { World } from './world';

const SIZE = 1024,
  SPAN = 200,
  at = (v: number) => ((v + SPAN / 2) / SPAN) * SIZE,
  px = (v: number) => (v / SPAN) * SIZE;
/**
 * Paints where the ground is packed earth (red), sand (green) or stubble (blue), and a second picture of the soft
 * shade around everything that stands on it. The ground shader breaks up the edges, so a small picture is enough.
 */
export function paintGround(): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const make = () => {
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    const x = c.getContext('2d')!;
    x.fillStyle = '#000';
    x.fillRect(0, 0, SIZE, SIZE);
    x.globalCompositeOperation = 'lighter';
    return [c, x] as const;
  };
  const [ec, e] = make(),
    [sc, s] = make();
  const spot = (q: CanvasRenderingContext2D, x: number, z: number, rx: number, rz: number, c: string, solid = 0.72) => {
    q.save();
    q.translate(at(x), at(z));
    q.scale(px(rx), px(rz));
    const g = q.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(${c},1)`);
    g.addColorStop(solid, `rgba(${c},1)`);
    g.addColorStop(1, `rgba(${c},0)`);
    q.fillStyle = g;
    q.fillRect(-1, -1, 2, 2);
    q.restore();
  };
  for (const p of PLACE_LIST) {
    if (p.id === 'green' || p.floor === 'grass') continue;
    const c = { earth: '255,0,0', sand: '0,255,0', stubble: '0,0,255', grass: '' }[p.floor];
    spot(e, p.x, p.z + 0.5, p.rx * 1.35, p.rz * 1.4, c);
  }
  // wide fields behind the farm and the hayfield, and the river's beach
  const { hayfield: h, farm: f } = PLACES;
  spot(e, h.x, h.z - 10, 16, 14, '0,0,255');
  spot(e, f.x + 1, f.z - 9, 17, 12, '0,0,255');
  e.lineCap = e.lineJoin = 'round';
  for (const line of PATHS)
    for (const [w, a] of [
      [4.2, 0.28],
      [2.9, 0.32],
      [1.8, 0.4],
    ]) {
      e.strokeStyle = `rgba(255,0,0,${a})`;
      e.lineWidth = px(w);
      e.beginPath();
      line.forEach(([x, z], i) => {
        if (!i) return e.moveTo(at(x), at(z));
        const q = line[i - 1];
        e.quadraticCurveTo(at(q[0]), at(q[1]), at((q[0] + x) / 2), at((q[1] + z) / 2));
        if (i === line.length - 1) e.lineTo(at(x), at(z));
      });
      e.stroke();
    }
  const shade = (q: Thing) => {
    for (const o of SHAPES[q.kind].solids) {
      const c = Math.cos(q.yaw),
        n = Math.sin(q.yaw),
        x = q.x + (o.x * c + o.z * n) * q.s,
        z = q.z + (-o.x * n + o.z * c) * q.s;
      if ('r' in o) spot(s, x, z, (o.r + 0.55) * q.s * 1.15, (o.r + 0.55) * q.s * 1.15, '150,0,0', 0.25);
      else {
        s.save();
        s.translate(at(x), at(z));
        s.rotate(-q.yaw);
        for (const [grow, a] of [
          [0.75, 0.2],
          [0.45, 0.22],
          [0.15, 0.28],
        ]) {
          s.fillStyle = `rgba(200,0,0,${a})`;
          s.beginPath();
          s.roundRect(
            px(-(o.hx + grow) * q.s),
            px(-(o.hz + grow) * q.s),
            px((o.hx + grow) * 2 * q.s),
            px((o.hz + grow) * 2 * q.s),
            px(grow),
          );
          s.fill();
        }
        s.restore();
      }
    }
  };
  for (const g of GROUPS) if (g.id !== 'horizon') g.things.filter((q) => q.kind !== 'bridge').forEach(shade);
  for (const [grow, a] of [
    [0.9, 0.16],
    [0.3, 0.3],
  ]) {
    s.fillStyle = `rgba(210,0,0,${a})`;
    s.fillRect(
      at(HOUSE.x - HOUSE.hx - grow),
      at(HOUSE.z - HOUSE.hz - grow),
      px((HOUSE.hx + grow) * 2),
      px(HOUSE.hz * 2 + HOUSE.porch + grow * 2),
    );
  }
  return [ec, sc].map((c) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 4;
    return t;
  }) as [THREE.CanvasTexture, THREE.CanvasTexture];
}

/** Everything outside the village green, drawn as instances: one model per kind, placed from the map. */
export class Land {
  readonly root = new THREE.Group();
  /** the house you can go into, by part */ readonly home = new Map<string, THREE.Mesh>();
  readonly house = new THREE.Group();
  private kinds = new Map<string, Scatter>();
  private models = new Map<string, THREE.Mesh>();
  private full = new Map<string, THREE.BufferGeometry>();
  private light = new Map<string, THREE.BufferGeometry>();
  private detailed = false;
  constructor(private world: World) {
    this.house.position.set(HOUSE.x, 0, HOUSE.z);
    this.root.add(this.house);
  }
  /** Models by name, in real size. They arrive quantized, with their size on the node. */
  private async geometries(files: string[]) {
    const out = new Map<string, THREE.BufferGeometry>();
    for (const g of await Promise.all(files.map(loadGlb)))
      g.scene.traverse((n) => {
        const m = n as THREE.Mesh;
        if (!m.isMesh) return;
        m.updateWorldMatrix(true, false);
        const q = m.geometry.clone();
        for (const k of ['position', 'normal'] as const) {
          const a = q.getAttribute(k),
            f = new Float32Array(a.count * 3);
          for (let i = 0; i < a.count; i++) f.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3);
          q.setAttribute(k, new THREE.BufferAttribute(f, 3));
        }
        q.applyMatrix4(m.matrixWorld);
        out.set(m.name.replace('__', ':'), q);
      });
    return out;
  }
  async load() {
    const [geo, crowns] = await Promise.all([
      this.geometries(['kit-far', 'home-far']),
      fetch(asset('/models/kit-leaves.json')).then((r) => {
        if (!r.ok) throw new Error(`kit-leaves ${r.status}`);
        return r.json() as Promise<Partial<Record<Kind, number[]>>>;
      }),
    ]);
    this.light = geo;
    const o = new THREE.Object3D(),
      all = GROUPS.flatMap((g) => g.things.map((t) => ({ t, always: g.id === 'horizon' }))),
      leaves: number[] = [];
    for (const k of new Set(all.map((q) => q.t.kind))) {
      const list = all.filter((q) => q.t.kind === k),
        at = list.map(({ t, always }) => {
          o.position.set(t.x, k === 'lotus' || k === 'boat' ? 0.02 : 0, t.z);
          o.rotation.y = t.yaw;
          o.scale.setScalar(t.s);
          o.updateMatrix();
          return { m: o.matrix.clone(), always };
        });
      for (const layer of ['near', 'leaves', 'glow'] as const) {
        const q = geo.get(`${k}:${layer}`);
        if (!q) continue;
        const cast = layer === 'near' ? k !== 'hedge' : layer === 'leaves' && k !== 'rice',
          s = new Scatter(q, this.world.surface(layer, layer === 'leaves'), at, cast, k);
        this.kinds.set(`${k}:${layer}`, s);
        this.root.add(s.group);
      }
      const c = crowns[k];
      if (c)
        for (const { t } of list) {
          const a = Math.cos(t.yaw),
            b = Math.sin(t.yaw);
          for (let i = 0; i < c.length; i += 6)
            leaves.push(
              t.x + (c[i] * a + c[i + 2] * b) * t.s,
              c[i + 1] * t.s,
              t.z + (-c[i] * b + c[i + 2] * a) * t.s,
              c[i + 3] + t.yaw,
              c[i + 4] * t.s,
              c[i + 5],
            );
        }
    }
    this.world.buildFoliage(leaves, this.root);
    for (const [k, q] of geo) {
      const [name, layer] = k.split(':') as [string, 'near' | 'leaves' | 'glow' | undefined];
      if (layer && !name.startsWith('item')) continue;
      const m = new THREE.Mesh(q, this.world.surface(layer ?? (name === 'glow' ? 'glow' : 'near')));
      m.castShadow = name !== 'glow' && layer !== 'glow';
      m.receiveShadow = true;
      if (layer) this.models.set(k, m);
      else {
        this.home.set(name, m);
        this.house.add(m);
      }
    }
    this.root.add(newYearSign());
    this.world.land.add(this.root);
  }
  /** The detailed models, for devices that can draw them. */
  async detail() {
    this.full = await this.geometries(['kit', 'home']);
    for (const [k, s] of this.kinds) {
      const g = this.full.get(k);
      if (g) s.detail(g);
    }
    for (const [k, m] of this.models) m.geometry = this.full.get(k) ?? m.geometry;
  }
  /** One piece of furniture, ready to place. */
  item(kind: string) {
    const own = homeMade(kind);
    if (own) return own;
    const g = new THREE.Group();
    for (const l of ['near', 'glow'] as const) {
      const m = this.models.get(`item-${kind}:${l}`);
      if (m) g.add(m.clone());
    }
    return g;
  }
  update(eye: Eye, t: Tier) {
    for (const s of this.kinds.values()) s.update(eye, t);
    const d = eye.from(HOUSE.x, HOUSE.z),
      full = t.near > 0 && this.full.size > 0 && d < t.near + 6 + (this.detailed ? 2 : 0);
    this.house.visible = d < t.far + 8;
    if (full === this.detailed) return;
    this.detailed = full;
    for (const [k, m] of this.home) m.geometry = (full ? this.full : this.light).get(k) ?? m.geometry;
  }
  dispose() {
    this.root.traverse((n) => {
      const m = n as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    for (const l of [this.full, this.light]) l.forEach((g) => g.dispose());
    this.root.removeFromParent();
  }
}
