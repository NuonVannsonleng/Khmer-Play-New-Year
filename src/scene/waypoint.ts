import * as THREE from 'three';
import type { GameModeId } from '@/games/core/types';
import { MAP_FLOORS } from '@/village/map';
import { Way } from '@/village/route';
import { SPOTS } from '@/village/spots';
import { groundAt } from '@/village/walk';
import { damp } from './view';

const ARROWS = 16,
  GAP = 1.25;
/** The point on the map in 3D: arrows on the ground that lead the way, and a picture of the game standing tall over it. */
export class Waypoint {
  readonly root = new THREE.Group();
  mode: GameModeId | null = null;
  way: Way | null = null;
  private arrows: THREE.InstancedMesh;
  private beam: THREE.Mesh;
  private pin: THREE.Sprite;
  private canvas = document.createElement('canvas');
  private tex: THREE.CanvasTexture;
  private next = 0;
  private flow = 0;
  private o = new THREE.Object3D();
  constructor() {
    const s = new THREE.Shape();
    s.moveTo(0, 0.34);
    s.lineTo(0.36, -0.06);
    s.lineTo(0.36, -0.3);
    s.lineTo(0, 0.08);
    s.lineTo(-0.36, -0.3);
    s.lineTo(-0.36, -0.06);
    // the tip points along +z
    const g = new THREE.ShapeGeometry(s).rotateX(Math.PI / 2);
    this.arrows = new THREE.InstancedMesh(
      g,
      new THREE.MeshBasicMaterial({ color: '#ffd34d', side: THREE.DoubleSide, toneMapped: false, fog: false }),
      ARROWS,
    );
    this.arrows.frustumCulled = false;
    const tube = new THREE.CylinderGeometry(1.15, 1.3, 11, 28, 1, true).translate(0, 5.5, 0),
      at = tube.getAttribute('position'),
      col = new Float32Array(at.count * 4);
    for (let i = 0; i < at.count; i++) col.set([1, 0.78, 0.25, at.getY(i) > 5 ? 0 : 0.5], i * 4);
    tube.setAttribute('color', new THREE.BufferAttribute(col, 4));
    this.beam = new THREE.Mesh(
      tube,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
        fog: false,
      }),
    );
    this.canvas.width = 256;
    this.canvas.height = 300;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.pin = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthTest: false, toneMapped: false, fog: false }),
    );
    this.pin.center.set(0.5, 0);
    this.pin.renderOrder = 19;
    this.beam.renderOrder = 12;
    this.root.add(this.arrows, this.beam, this.pin);
    this.root.visible = false;
  }
  set(m: GameModeId | null, picture?: HTMLImageElement) {
    this.mode = m;
    this.root.visible = !!m;
    this.next = 0;
    if (!m) {
      this.way = null;
      return;
    }
    const s = SPOTS[m];
    this.way = new Way(s.x, s.z);
    this.beam.position.set(s.x, 0.02, s.z);
    this.draw(picture);
  }
  private draw(im?: HTMLImageElement) {
    const x = this.canvas.getContext('2d')!;
    x.clearRect(0, 0, 256, 300);
    x.fillStyle = '#c83e37';
    x.beginPath();
    x.arc(128, 124, 118, 0, 7);
    x.moveTo(78, 222);
    x.lineTo(128, 296);
    x.lineTo(178, 222);
    x.fill();
    x.fillStyle = '#fff';
    x.beginPath();
    x.arc(128, 124, 104, 0, 7);
    x.fill();
    if (im?.naturalWidth) {
      x.save();
      x.beginPath();
      x.arc(128, 124, 97, 0, 7);
      x.clip();
      const h = im.naturalHeight,
        w = im.naturalWidth;
      x.drawImage(im, (w - h) / 2, 0, h, h, 31, 27, 194, 194);
      x.restore();
    }
    this.tex.needsUpdate = true;
  }
  update(dt: number, x: number, y: number, z: number, cam: { x: number; z: number }, reduced: boolean) {
    const w = this.way;
    if (!w) return;
    this.next -= dt;
    if (this.next <= 0) {
      this.next = 0.15;
      w.update(x, z, y);
    }
    if (!reduced) this.flow = (this.flow + dt * 1.5) % GAP;
    const p = w.points,
      o = this.o;
    let n = 0,
      want = 1.1 + this.flow,
      d = 0;
    // from where you stand, along the way
    let [ax, az] = [x, z];
    for (let i = w.at + 1; i < p.length && n < ARROWS; i++) {
      const [bx, bz] = p[i],
        l = Math.hypot(bx - ax, bz - az);
      while (n < ARROWS && l > 0 && d + l >= want) {
        const k = (want - d) / l,
          px = ax + (bx - ax) * k,
          pz = az + (bz - az) * k;
        o.position.set(px, groundAt(MAP_FLOORS, px, pz, y + 0.6) + 0.045, pz);
        o.rotation.y = Math.atan2(bx - ax, bz - az);
        // they grow in front of you and shrink away at the far end
        o.scale.setScalar(Math.min(1, (want - 0.9) * 1.4, (ARROWS * GAP + 1.1 - want) * 0.6) * 0.9);
        o.updateMatrix();
        this.arrows.setMatrixAt(n++, o.matrix);
        want += GAP;
      }
      d += l;
      [ax, az] = [bx, bz];
    }
    this.arrows.count = n;
    this.arrows.instanceMatrix.needsUpdate = true;
    const s = this.beam.position,
      far = Math.hypot(s.x - cam.x, s.z - cam.z),
      k = Math.max(0.9, far * 0.085);
    this.pin.scale.set(k, k * 1.17, 1);
    this.pin.position.set(s.x, 2.9 + Math.min(4, far * 0.03) + (reduced ? 0 : Math.sin(performance.now() / 260) * 0.08 * k), s.z);
    const near = Math.hypot(s.x - x, s.z - z) < 7,
      m = this.pin.material;
    m.opacity += ((near ? 0.75 : 1) - m.opacity) * damp(6, dt);
  }
  dispose() {
    this.tex.dispose();
  }
}
