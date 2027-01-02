import * as THREE from 'three';
import { audio } from '@/audio/engine';
import type { CopyKey } from '@/i18n/en';
import { houseStorage, type HomeState, useHome } from '@/store/home';
import {
  crowded,
  fits,
  HOUSE,
  indoors,
  type Item,
  type ItemKind,
  ITEMS,
  MAX_ITEMS,
  PORCH_Z,
  readItems,
  toHouse,
  toWorld,
  upstairs,
} from '@/village/house';
import { GROUPS } from '@/village/map';
import type { Solid, Walker } from '@/village/walk';
import type { Actor } from './actor';
import { Bits, mesh, Reach } from './festkit';
import { P } from './pose';
import { damp, v3 } from './view';
import type { World } from './world';

/** Offering tables for the new angel: one by the big house, one at the green, one under the bodhi tree. */
const ALTARS = GROUPS.flatMap((g) => g.things.filter((t) => t.kind === 'altar'));
type Near = { t: 'item'; item: Item } | { t: 'altar'; i: number };
/** Everything you can do at home: sit, light a lamp, move the furniture, and make an offering. */
export class Home {
  readonly root = new THREE.Group();
  items: Item[] = [];
  private objs = new Map<number, THREE.Group>();
  private near: Near | null = null;
  private held: { kind: ItemKind; o: THREE.Group; turn: number; from: Item | null } | null = null;
  seat: Item | null = null;
  /** seconds of bowing left */ private bow = 0;
  private altar = 0;
  private lit = ALTARS.map(() => false);
  private flames = ALTARS.map(() => new THREE.Group());
  private smoke = new Bits(
    70,
    new THREE.SphereGeometry(0.022, 7, 5),
    new THREE.MeshBasicMaterial({ color: '#e9e6e0', transparent: true, opacity: 0.3, depthWrite: false }),
    2.4,
    -0.22,
  );
  private puffAt = 0;
  private hands: Reach | null = null;
  private ring: THREE.Mesh;
  private t = 0;
  constructor(
    private world: World,
    private solidsChanged: () => void,
  ) {
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.5, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#7bd08c', transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }),
    );
    this.ring.visible = false;
    this.root.add(this.smoke.mesh, this.ring);
    ALTARS.forEach((a, i) => {
      const g = this.flames[i],
        m = new THREE.MeshBasicMaterial({ color: '#ffcf5a', toneMapped: false });
      for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) {
        const f = mesh(new THREE.SphereGeometry(0.018, 8, 8), m, x * 0.9, 1.17, 0.26);
        f.scale.y = 1.9;
        f.castShadow = false;
        g.add(f);
      }
      g.position.set(a.x, 0, a.z);
      g.rotation.y = a.yaw;
      g.scale.setScalar(a.s);
      g.visible = false;
      this.root.add(g);
    });
  }
  build() {
    this.items = readItems(houseStorage.read());
    this.items.forEach((i) => this.show(i));
    this.solidsChanged();
  }
  private show(i: Item) {
    const o = this.world.map.item(i.kind),
      [x, z] = toWorld(i.x, i.z);
    o.position.set(x, HOUSE.y, z);
    o.rotation.y = i.yaw;
    this.objs.get(i.id)?.removeFromParent();
    this.objs.set(i.id, o);
    this.root.add(o);
    this.glow(i);
  }
  private glow(i: Item) {
    const m = this.objs.get(i.id)?.children[1];
    if (m) m.visible = !!i.on;
  }
  private save() {
    houseStorage.write(this.items);
    this.solidsChanged();
  }
  solids(): Solid[] {
    return this.items
      .filter((i) => ITEMS[i.kind].solid)
      .map((i) => {
        const [x, z] = toWorld(i.x, i.z);
        return { x, z, r: ITEMS[i.kind].r * 0.78, y0: HOUSE.y, y1: HOUSE.y + 1 };
      });
  }
  private set(s: Partial<HomeState>) {
    const now = useHome.getState();
    if ((Object.keys(s) as (keyof HomeState)[]).some((k) => now[k] !== s[k])) useHome.setState(s);
  }
  /** One press does whatever the button says. */
  press(w: Walker, me: Actor) {
    if (this.seat) return this.stand(w);
    if (this.held) return this.put();
    const n = this.near;
    if (!n) return;
    if (useHome.getState().arranging) {
      if (n.t === 'item') this.lift(n.item);
      return;
    }
    if (n.t === 'altar') {
      this.altar = n.i;
      this.bow = 3;
      this.lit[n.i] = true;
      w.goal = null;
      w.vx = w.vz = 0;
      me.mood = 'calm';
      audio.bell();
      window.setTimeout(() => this.set({ wish: useHome.getState().wish + 1 }), 1500);
      return;
    }
    const u = ITEMS[n.item.kind].use;
    if (u === 'light') {
      n.item.on = !n.item.on;
      this.glow(n.item);
      houseStorage.write(this.items);
      audio.tap();
    } else if (u === 'drum') {
      audio.unlock();
      audio.drum({ v: 0.9 });
      me.play('wave', { fade: 0.1, restart: true });
    } else if (u) this.seat = n.item;
  }
  stand(w: Walker) {
    const s = this.seat;
    if (!s) return;
    this.seat = null;
    const [x, z] = this.beside(s);
    w.place(x, z, s.yaw, HOUSE.y);
  }
  /** a free place to put your feet next to something */
  private beside(i: Item): [number, number] {
    for (let k = 0; k < 12; k++) {
      const a = i.yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 6),
        r = ITEMS[i.kind].r + 0.36,
        x = i.x + Math.sin(a) * r,
        z = i.z + Math.cos(a) * r,
        inRoom =
          Math.abs(x) < HOUSE.hx - 0.4 &&
          ((z > -HOUSE.hz + 0.4 && z < HOUSE.hz - 0.4) || (z > HOUSE.hz + 0.4 && z < PORCH_Z - 0.4));
      if (
        inRoom &&
        !this.items.some((o) => o !== i && ITEMS[o.kind].solid && Math.hypot(o.x - x, o.z - z) < ITEMS[o.kind].r * 0.78 + 0.3)
      )
        return toWorld(x, z);
    }
    return toWorld(HOUSE.doorX, 0.6);
  }
  arrange(on: boolean) {
    if (!on) this.away();
    this.set({ arranging: on });
  }
  /** Carry something new, or pick up what is already there. */
  take(kind: ItemKind) {
    this.away();
    if (this.items.length >= MAX_ITEMS) return;
    const o = this.world.map.item(kind);
    this.root.add(o);
    this.held = { kind, o, turn: 0, from: null };
    this.set({ held: kind });
  }
  private lift(i: Item) {
    this.objs.get(i.id)?.removeFromParent();
    this.objs.delete(i.id);
    this.items = this.items.filter((x) => x !== i);
    const o = this.world.map.item(i.kind);
    this.root.add(o);
    this.held = { kind: i.kind, o, turn: i.yaw, from: i };
    this.near = null;
    this.set({ held: i.kind });
    this.solidsChanged();
    audio.thump({ v: 0.4 });
  }
  turn() {
    if (this.held) this.held.turn += Math.PI / 4;
  }
  private spot: { x: number; z: number; ok: boolean } = { x: 0, z: 0, ok: false };
  private put() {
    const h = this.held;
    if (!h || !this.spot.ok) return;
    const id = Math.max(0, ...this.items.map((i) => i.id)) + 1,
      i: Item = {
        id,
        kind: h.kind,
        x: this.spot.x,
        z: this.spot.z,
        yaw: h.turn,
        ...(['lamp', 'lantern', 'tv'].includes(h.kind) ? { on: true } : {}),
      };
    h.o.removeFromParent();
    this.held = null;
    this.items.push(i);
    this.show(i);
    this.save();
    this.set({ held: null });
    audio.thump({ v: 0.6 });
  }
  /** Put what you carry back into storage. */
  away() {
    if (!this.held) return;
    this.held.o.removeFromParent();
    this.held = null;
    this.set({ held: null });
    this.save();
  }
  reset() {
    this.away();
    this.seat = null;
    this.objs.forEach((o) => o.removeFromParent());
    this.objs.clear();
    houseStorage.write(null);
    this.build();
  }
  get busy() {
    return this.bow > 0;
  }
  forget() {
    this.hands = null;
  }
  /** Returns true while the person is sitting or bowing, and has been posed here. */
  update(dt: number, w: Walker, me: Actor): boolean {
    this.t += dt;
    const up = upstairs(w.x, w.y, w.z),
      st = useHome.getState();
    if (!up && (st.arranging || this.held)) this.arrange(false);
    const [hx, hz] = toHouse(w.x, w.z);
    // what is within reach
    this.near = null;
    if (up && !this.held) {
      let bd = 1.25;
      for (const i of this.items) {
        if (!st.arranging && !ITEMS[i.kind].use) continue;
        const d = Math.hypot(i.x - hx, i.z - hz) - ITEMS[i.kind].r * 0.5 + (i.kind === 'mat' ? 0.25 : 0);
        if (d < bd) {
          bd = d;
          this.near = { t: 'item', item: i };
        }
      }
    } else if (!up && w.y < 0.5)
      for (const [i, a] of ALTARS.entries()) if (Math.hypot(a.x - w.x, a.z - w.z) < 1.9) this.near = { t: 'altar', i };
    if (this.held) {
      const f = 1.0,
        x = Math.round((hx + Math.sin(w.yaw) * f) * 10) / 10,
        z = Math.round((hz + Math.cos(w.yaw) * f) * 10) / 10,
        ok = fits(this.held.kind, x, z) && !crowded(this.items, this.held.kind, x, z),
        [X, Z] = toWorld(x, z);
      this.spot = { x, z, ok };
      this.held.o.position.lerp(v3(X, HOUSE.y + 0.06, Z), damp(18, dt));
      this.held.o.rotation.y +=
        Math.atan2(Math.sin(this.held.turn - this.held.o.rotation.y), Math.cos(this.held.turn - this.held.o.rotation.y)) *
        damp(14, dt);
      this.ring.visible = true;
      this.ring.position.set(X, HOUSE.y + 0.03, Z);
      this.ring.scale.setScalar(Math.max(0.7, ITEMS[this.held.kind].r * 1.5));
      (this.ring.material as THREE.MeshBasicMaterial).color.set(ok ? '#7bd08c' : '#d9503f');
    } else this.ring.visible = false;
    let act: CopyKey | null = null;
    const n = this.near as Near | null;
    if (this.seat) act = 'home.stand';
    else if (this.held) act = 'home.put';
    else if (this.bow > 0) act = null;
    else if (n?.t === 'altar') act = 'home.incense';
    else if (n) {
      const i = n.item,
        u = ITEMS[i.kind].use;
      act = st.arranging
        ? 'home.lift'
        : u === 'light'
          ? i.on
            ? 'home.off'
            : 'home.on'
          : u === 'drum'
            ? 'home.drum'
            : 'home.sit';
    }
    this.set({ act, upstairs: up, ok: !this.held || this.spot.ok, full: this.items.length >= MAX_ITEMS });
    // the lit altars
    this.flames.forEach((f, i) => {
      f.visible = this.lit[i];
      if (f.visible) f.children.forEach((c, k) => (c.scale.y = 1.9 + Math.sin(this.t * 11 + k * 2) * 0.35));
    });
    this.puffAt -= dt;
    if (this.puffAt < 0) {
      this.puffAt = 0.09;
      const a = ALTARS[this.altar];
      if (this.lit[this.altar]) this.smoke.burst(v3(a.x, 1.34, a.z), 1, v3(this.world.wind.x * 0.1, 0.16, 0), 0.07, 0.9);
    }
    this.smoke.update(dt);
    for (const i of this.items)
      if (i.kind === 'fan' && i.on) this.objs.get(i.id)!.rotation.y = i.yaw + Math.sin(this.t * 0.9) * 0.5;
    // sitting and bowing take over the body
    if (this.seat) {
      const i = this.seat,
        q = ITEMS[i.kind],
        [x, z] = toWorld(i.x, i.z),
        floor = i.kind === 'mat',
        out = i.kind === 'bed' ? 0.28 : 0;
      me.pos.lerp(
        v3(
          x + Math.sin(i.yaw) * out,
          HOUSE.y + (floor ? 0.02 : Math.max(-0.1, (q.seat ?? 0.46) - 0.47)),
          z + Math.cos(i.yaw) * out,
        ),
        damp(12, dt),
      );
      me.turnTo(i.yaw, dt, 10);
      me.play(floor ? 'sitChat' : 'king', { fade: 0.25 });
      me.lookAt = null;
      return true;
    }
    if (this.bow > 0) {
      this.bow -= dt;
      const a = ALTARS[this.altar],
        k = Math.min(1, (3 - this.bow) * 2.5, this.bow * 2.5);
      this.hands ??= new Reach(me);
      me.face2(a.x, a.z, dt, 8);
      if (me.current === 'walk') me.idle(0.2);
      // palms together at the chest, and a slow bow
      this.hands.to('L', 0.022, 1.17, 0.2, k, dt, 16);
      this.hands.to('R', -0.022, 1.17, 0.2, k, dt, 16);
      const b = k * (0.6 + 0.4 * Math.sin(Math.min(1, (3 - this.bow) / 2.2) * Math.PI));
      me.modify = (p) => {
        p[P.sp] += 15 * b;
        p[P.hd] += 13 * b;
      };
      if (this.bow <= 0) {
        me.modify = null;
        me.goals.L = me.goals.R = null;
        this.hands = null;
        me.mood = 'grin';
      }
      return true;
    }
    return false;
  }
  /** Take off the roof and the near walls while you are inside, so you can always see yourself. */
  cutaway(w: Walker, camYaw: number) {
    const h = this.world.map.home,
      up = upstairs(w.x, w.y, w.z),
      inside = indoors(w.x, w.y, w.z),
      s = Math.sin(camYaw),
      c = Math.cos(camYaw);
    const show = (k: string, on: boolean) => {
      const m = h.get(k);
      if (m) m.visible = on;
    };
    show('roof', !up);
    show('glow', !up);
    show('wall-s', !(up && (inside ? c > 0.15 : c < -0.15)));
    show('wall-n', !(up && c < -0.15));
    show('wall-e', !(up && s > 0.3));
    show('wall-w', !(up && s < -0.3));
  }
  dispose() {
    this.root.removeFromParent();
  }
}
