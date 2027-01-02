import * as THREE from 'three';
import type { AvatarId } from '@/games/core/types';
import type { Walker } from '@/village/walk';
import type { Actor } from './actor';
import { bamboo } from './festkit';
import { v3 } from './view';
import { dressUp } from './wear';

/** The market stall beside the yard. Its roof and shelves are part of the yard; the board and the seller stand here. */
export const STALL = { x: 8.7, z: -4.4, yaw: -0.72, reach: 3.1 } as const;
function board() {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 256;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const draw = () => {
    const x = c.getContext('2d')!;
    x.fillStyle = '#1f3a5f';
    x.fillRect(0, 0, 768, 256);
    x.strokeStyle = '#f1c75b';
    x.lineWidth = 12;
    x.strokeRect(14, 14, 740, 228);
    // one big coin
    x.fillStyle = '#f1c75b';
    x.beginPath();
    x.arc(138, 128, 78, 0, 7);
    x.fill();
    x.strokeStyle = '#a8741a';
    x.lineWidth = 8;
    x.beginPath();
    x.arc(138, 128, 58, 0, 7);
    x.stroke();
    x.fillStyle = '#a8741a';
    x.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 5) * Math.PI,
        r = i % 2 ? 18 : 42;
      x.lineTo(138 + Math.sin(a) * r, 128 - Math.cos(a) * r);
    }
    x.fill();
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#ffe9a8';
    x.font = '700 104px "Kantumruy Pro", sans-serif';
    x.fillText('ហាង', 482, 92);
    x.fillStyle = '#fff';
    x.font = '700 70px "Outfit Variable", sans-serif';
    x.fillText('Shop', 482, 186);
    t.needsUpdate = true;
  };
  draw();
  void Promise.all([
    document.fonts.load('700 70px "Outfit Variable"', 'Shop'),
    document.fonts.load('700 104px "Kantumruy Pro"', 'ហាង'),
  ])
    .then(draw)
    .catch(() => {});
  return new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.7), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
}
export class ShopStall {
  readonly root = new THREE.Group();
  private seller: Actor | null = null;
  private who: AvatarId = 'maly';
  private greeted = -99;
  constructor() {
    const b = board();
    b.position.set(0, 3.05, 1.0);
    this.root.add(b);
    for (const s of [-1, 1]) this.root.add(bamboo(v3(s * 1.1, 0, 0.97), v3(s * 1.1, 3.45, 0.97)));
    this.root.position.set(STALL.x, 0, STALL.z);
    this.root.rotation.y = STALL.yaw;
  }
  /** Somebody other than you keeps the shop, wearing what it sells. */
  async open(you: AvatarId, make: (id: AvatarId) => Promise<Actor>) {
    const who: AvatarId = you === 'maly' ? 'bopha' : 'maly';
    if (this.seller && this.who === who) return;
    this.who = who;
    const a = await make(who);
    if (this.who !== who) return a.dispose();
    this.seller?.dispose();
    this.seller = a;
    a.mood = 'grin';
    dressUp(a, ['hat-jasmine', 'neck-red']);
    const at = v3(0, 0, -0.45).applyAxisAngle(v3(0, 1, 0), STALL.yaw);
    a.teleport(STALL.x + at.x, STALL.z + at.z, STALL.yaw).idle(0);
    this.root.parent?.add(a.group);
  }
  /** Returns true while you stand in front of it. */
  update(dt: number, w: Walker, t: number, dress: (a: Actor, id: AvatarId, x: number, z: number) => string) {
    const d = Math.hypot(w.x - STALL.x, w.z - STALL.z),
      at = d < STALL.reach && w.y < 0.5,
      a = this.seller;
    this.root.visible = d < 60;
    if (!a) return at;
    if (d > 46) a.show('none');
    else if (dress(a, this.who, a.pos.x, a.pos.z) !== 'none') {
      if (d < 4.5 && t - this.greeted > 20) {
        this.greeted = t;
        a.play('wave', { fade: 0.2 });
      } else if (a.current === 'wave' && t - this.greeted > 1.7) a.idle(0.25);
      a.lookAt = d < 6 ? v3(w.x, w.y + 1.4, w.z) : null;
      a.update(dt);
    }
    return at;
  }
  close() {
    this.seller?.dispose();
    this.seller = null;
  }
}
