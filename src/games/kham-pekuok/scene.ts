import * as THREE from 'three';
import { bamboo, Bits, bystanders, mesh, paint, Reach } from '@/scene/festkit';
import { P } from '@/scene/pose';
import { castList, damp, disposeTree, type GameView, type Shot, v3, type ViewFactory } from '@/scene/view';
import { KHAM, type KhamSim } from './classic';

const BALL = 0.118;
/** A jicama with real bites out of it: every bite pushes a hollow into the surface and shows the white inside. */
class Jicama {
  readonly mesh: THREE.Mesh;
  private base: Float32Array;
  private bites: THREE.Vector3[] = [];
  private shown = -1;
  constructor(seed: number) {
    const g = new THREE.SphereGeometry(1, 42, 30),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i)),
        y = p.getY(i),
        k = 1 + 0.05 * Math.sin(a * 4 + seed) * (1 - y * y);
      p.setXYZ(i, p.getX(i) * k, y * 0.8 + 0.1 * Math.max(0, y) ** 3, p.getZ(i) * k);
    }
    this.base = new Float32Array(p.array);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3), 3));
    this.mesh = mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
    this.mesh.scale.setScalar(BALL);
    for (let i = 0; i < KHAM.bites; i++) {
      const a = Math.PI / 2 + (i % 2 ? 1 : -1) * (0.25 + 0.2 * i),
        y = -0.55 + ((i * 7) % 11) / 10;
      this.bites.push(v3(Math.cos(a) * Math.sqrt(1 - y * y), y * 0.8, Math.sin(a) * Math.sqrt(1 - y * y)));
    }
    this.eat(0);
  }
  eat(n: number) {
    if (n === this.shown) return;
    this.shown = n;
    const p = this.mesh.geometry.attributes.position,
      c = this.mesh.geometry.attributes.color,
      v = v3(),
      skin = new THREE.Color(),
      A = new THREE.Color('#c79a5b'),
      B = new THREE.Color('#9c6f3c'),
      W = new THREE.Color('#f8f1dd');
    for (let i = 0; i < p.count; i++) {
      v.fromArray(this.base, i * 3);
      let cut = 0;
      for (let k = 0; k < n; k++) {
        const d = v.distanceTo(this.bites[k]);
        if (d < 0.62) cut = Math.max(cut, Math.min(1, (0.62 - d) * 5));
      }
      const core = 0.3 + 0.16 * Math.sin(i * 1.3);
      v.multiplyScalar(1 - cut * (0.34 + core * 0.14));
      p.setXYZ(i, v.x, v.y, v.z);
      skin.copy(A).lerp(B, 0.5 + 0.5 * Math.sin(this.base[i * 3 + 1] * 22 + this.base[i * 3] * 5));
      skin.lerp(W, Math.min(1, cut * 1.6));
      c.setXYZ(i, skin.r, skin.g, skin.b);
    }
    p.needsUpdate = c.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
    this.mesh.visible = n < KHAM.bites;
  }
}
export const createView: ViewFactory<KhamSim> = async (ctx, sim) => {
  const root = ctx.root,
    N = Math.max(2, ctx.cfg.players.length),
    gap = N > 4 ? 1.02 : 1.56,
    seat = ctx.cfg.players.map((p, i) => ctx.cfg.players.slice(0, i).filter((q) => q.team === p.team).length),
    // one team on the left of the pole, the other on the right
    X = Array.from({ length: N }, (_, i) =>
      N === 2 ? (i - 0.5) * gap : (ctx.cfg.players[i].team ? 1 : -1) * (gap * (0.62 + seat[i])),
    ),
    W = Math.max(...X.map(Math.abs)) + 1.12,
    ids = castList(ctx.cfg, N > 8 ? N : N + 4),
    acts = await Promise.all(ids.map((id, i) => ctx.actor(id, i < 2 && N < 12)));
  acts.forEach((a) => root.add(a.group));
  const eaters = acts.slice(0, N),
    friends = acts.slice(N);
  bystanders(
    friends,
    [
      [-W - 0.6, -0.9],
      [W + 0.6, -0.9],
      [-W - 1.3, 0.1],
      [W + 1.3, 0.1],
    ],
    v3(0, 1.1, 0.2),
  );
  const wood = new THREE.Group();
  const mouth: THREE.Vector3[] = [];
  const hands = eaters.map((a, i) => {
    a.teleport(X[i], 0, 0).play('ready', { fade: 0 });
    a.update(0.016);
    const h = a.joint('head', v3());
    // the string is measured to everyone's own mouth
    mouth.push(v3(X[i], h.y + 0.045, 0.3));
    return new Reach(a);
  });
  const top = 1.14 + KHAM.string;
  wood.add(
    bamboo(v3(-W, 0, 0.3), v3(-W, top + 0.14, 0.3), 0.045),
    bamboo(v3(W, 0, 0.3), v3(W, top + 0.14, 0.3), 0.045),
    bamboo(v3(-W - 0.25, top, 0.3), v3(W + 0.25, top, 0.3), 0.038),
  );
  root.add(wood);
  const line = new THREE.MeshStandardMaterial({ color: '#efe3c8', roughness: 0.9 });
  const fruit = X.map((_, i) => {
    const j = new Jicama(i * 2),
      s = mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 6), line),
      ring = new THREE.Mesh(
        new THREE.RingGeometry(0.145, 0.168, 40),
        new THREE.MeshBasicMaterial({ color: '#fff3dc', transparent: true, opacity: 0.6, depthTest: false, toneMapped: false }),
      );
    ring.position.copy(mouth[i]).add(v3(0, 0, 0.13));
    ring.renderOrder = 6;
    root.add(j.mesh, s, ring);
    return { j, s, ring, lean: 0, x: 0 };
  });
  const crumbs = new Bits(40, new THREE.IcosahedronGeometry(0.012, 0), paint('#f8f1dd'), 0.7);
  root.add(crumbs.mesh);
  let over = false;
  return {
    events(ev) {
      for (const e of ev) {
        const a = eaters[e.p ?? 0];
        if (e.type === 'bite') {
          fruit[e.p!].lean = 1;
          crumbs.burst(mouth[e.p!], e.flag ? 10 : 6, v3(0, 0.5, 0.4), 1.6);
          a.mood = 'grin';
        } else if (e.type === 'bump') {
          fruit[e.p!].lean = 0.8;
          a.mood = 'oh';
        } else if (e.type === 'win') {
          over = true;
          eaters.forEach((q, i) => {
            const w = e.p === sim.sideOf(i) || e.p === -1;
            q.play(w ? 'cheer' : 'laugh', { fade: 0.2 });
            q.mood = 'laugh';
          });
          if (e.p! >= 0) ctx.world.celebrate(N === 2 ? X[e.p!] : (e.p ? 1 : -1) * W * 0.5, 1.9, 0.3);
          friends.forEach((f) => f.play('cheer', { fade: 0.2, then: 'clapLoop' }));
        } else if (e.type === 'brace') {
          over = false;
          eaters.forEach((q) => q.play('ready', { fade: 0.25 }));
        }
      }
    },
    update(dt, _a, t) {
      const s = sim.snapshot();
      s.fruit.forEach((f, i) => {
        const F = fruit[i],
          m = mouth[i],
          a = eaters[i],
          L = KHAM.string,
          x = m.x + Math.sin(f.th) * L,
          y = m.y + L - Math.cos(f.th) * L;
        F.x += (Math.sin(f.th) * L - F.x) * damp(30, dt);
        F.j.mesh.position.set(x, y - BALL * 0.1, m.z);
        F.j.mesh.rotation.set(0, f.roll, -f.th);
        F.j.eat(KHAM.bites - f.left);
        F.s.position.set((x + m.x) / 2, (y + m.y + L) / 2 + 0.04, m.z);
        F.s.scale.y = L - 0.02;
        F.s.rotation.z = f.th;
        F.lean *= Math.exp(-5.5 * dt);
        const on = s.phase === 'eat' && !f.chew && !f.bump && Math.abs(Math.sin(f.th) * L) < KHAM.reach,
          M = F.ring.material as THREE.MeshBasicMaterial;
        F.ring.visible = s.phase !== 'over' && sim.hand(i);
        M.color.set(on ? '#ffd24a' : '#fff3dc');
        M.opacity = on ? 1 : 0.45;
        F.ring.scale.setScalar(on ? 1.1 : 1);
        if (!over) {
          // hands held behind the back the whole time
          hands[i].to('L', 0.07, 0.86, -0.17, 1, dt);
          hands[i].to('R', -0.07, 0.83, -0.18, 1, dt);
          const chew = f.chew > 0 ? Math.sin(t * 24) * 2.2 : 0,
            bite = F.lean;
          a.modify = (p) => {
            p[P.sp] += 7 + bite * 13;
            p[P.hd] += -4 - bite * 6 + chew;
            p[P.sp + 2] += F.x * -14 * (1 - bite);
          };
          a.lookAt = F.j.mesh.position;
          if (f.bump <= 0 && a.mood === 'oh') a.mood = 'focus';
        } else {
          a.modify = null;
          hands[i].rest(dt);
          a.lookAt = null;
        }
        a.update(dt);
      });
      friends.forEach((f) => f.update(dt));
      crumbs.update(dt);
    },
    shot(portrait): Shot {
      if (N > 2)
        return portrait
          ? { at: v3(X[sim.eyes], 1.25, 0.2), yaw: 0.06, pitch: 0.1, w: 2.7, h: 2.3, fov: 36 }
          : {
              at: v3(X[sim.eyes] * Math.max(0, 1 - 3.4 / W), 1.25, 0.2),
              yaw: 0.04,
              pitch: 0.09,
              w: Math.min(W * 2 + 0.4, 7.4),
              h: 2.4,
              fov: 34,
            };
      const x = ctx.cfg.live || portrait ? X[sim.eyes] * (portrait ? 0.75 : 0.25) : 0;
      return portrait
        ? { at: v3(x, 1.32, 0.2), yaw: 0.06, pitch: 0.07, w: 1.95, h: 2.1, fov: 36 }
        : { at: v3(x, 1.3, 0.2), yaw: 0.04, pitch: 0.07, w: 4.2, h: 2.15, fov: 34 };
    },
    dispose() {
      acts.forEach((a) => a.dispose());
      disposeTree(wood);
    },
  } satisfies GameView;
};
