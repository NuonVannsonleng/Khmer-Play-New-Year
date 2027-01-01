import * as THREE from 'three';
import type { AvatarId, GameEvent, MatchConfig, Sim } from '@/games/core/types';
import type { Actor } from './actor';
import type { World } from './world';

/** A directed camera: what to keep in frame and from where. The stage solves the distance for any aspect ratio. */
export interface Shot {
  at: THREE.Vector3;
  yaw: number;
  pitch: number;
  w: number;
  h: number;
  fov: number;
  ease?: number;
}
export type CastId = AvatarId | 'maly' | 'chan' | 'veha';
export const EVERYONE: CastId[] = ['dara', 'vannak', 'sreypov', 'rith', 'bopha', 'sokha', 'maly', 'chan', 'veha'];
export interface ViewCtx {
  root: THREE.Group;
  world: World;
  cfg: MatchConfig;
  actor(id: CastId, hi?: boolean): Promise<Actor>;
  portrait(id: CastId): THREE.Texture;
  reduced(): boolean;
  narrow(): boolean;
  demo: boolean;
}
export interface GameView {
  /** Called right after every fixed step, so the view can keep previous and current states for interpolation. */
  tick?(): void;
  events(ev: GameEvent[]): void;
  update(dt: number, alpha: number, t: number): void;
  shot(portrait: boolean): Shot;
  dispose(): void;
}
export type ViewFactory<S extends Sim = Sim> = (ctx: ViewCtx, sim: S) => Promise<GameView>;
export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
/** Cast the two avatars first, then fill the remaining parts with the other friends in a fixed order. */
export function castList(cfg: MatchConfig, n: number): CastId[] {
  const a = cfg.players.map((p) => p.avatar as CastId);
  return [...a, ...EVERYONE.filter((e) => !a.includes(e))].slice(0, n);
}
/** Chalk mark on packed earth. */
export function chalk(x0: number, z0: number, x1: number, z1: number, w = 0.05, color = '#f6ead8', opacity = 0.62) {
  const g = new THREE.PlaneGeometry(Math.hypot(x1 - x0, z1 - z0), w).rotateX(-Math.PI / 2),
    m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 1, depthWrite: false }));
  m.position.set((x0 + x1) / 2, 0.008, (z0 + z1) / 2);
  m.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
  m.receiveShadow = true;
  m.renderOrder = 1;
  return m;
}
/** Dotted 3D guide made from small spheres. */
export class Dots {
  readonly mesh: THREE.InstancedMesh;
  private o = new THREE.Object3D();
  constructor(
    private n: number,
    r = 0.028,
    color = '#fff6e4',
  ) {
    this.mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(r, 10, 8),
      new THREE.MeshBasicMaterial({ color, toneMapped: false }),
      n,
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  path(p: number[], flow = 0) {
    const pts = p.length / 3,
      n = this.n;
    this.mesh.visible = pts > 2;
    for (let i = 0; i < n; i++) {
      const u = ((i + flow) / n) * (pts - 1),
        a = Math.min(pts - 2, Math.floor(u)),
        f = u - a;
      this.o.position.set(
        p[a * 3] + (p[a * 3 + 3] - p[a * 3]) * f,
        p[a * 3 + 1] + (p[a * 3 + 4] - p[a * 3 + 1]) * f,
        p[a * 3 + 2] + (p[a * 3 + 5] - p[a * 3 + 2]) * f,
      );
      const k = i / n;
      this.o.scale.setScalar(0.65 + 0.5 * Math.sin(Math.min(1, k * 6) * 1.57) * (1 - k * 0.35));
      this.o.updateMatrix();
      this.mesh.setMatrixAt(i, this.o.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  hide() {
    this.mesh.visible = false;
  }
}
export function disposeTree(o: THREE.Object3D) {
  o.removeFromParent();
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh && !(c as THREE.Line).isLine) return;
    if ((c as THREE.SkinnedMesh).isSkinnedMesh) return;
    m.geometry?.dispose();
    (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x?.dispose());
  });
}
