import * as THREE from 'three';
import { Bits, bucket, bystanders, mesh, paint, Reach } from '@/scene/festkit';
import { P } from '@/scene/pose';
import { groundRing } from '@/scene/props';
import { castList, chalk, damp, type GameView, type Shot, v3, type ViewFactory } from '@/scene/view';
import { BOUM, type BoumSim } from './classic';

const Z = [0.85, -0.85];
function bottle() {
  const g = new THREE.Group(),
    pts = [
      [0.001, 0],
      [0.105, 0],
      [0.11, 0.03],
      [0.11, 0.36],
      [0.09, 0.43],
      [0.035, 0.5],
      [0.034, 0.58],
      [0.041, 0.585],
      [0.041, 0.6],
    ].map(([x, y]) => new THREE.Vector2(x, y));
  const glass = new THREE.Mesh(
    new THREE.LatheGeometry(pts, 32),
    new THREE.MeshPhysicalMaterial({
      color: '#dff3ee',
      transparent: true,
      opacity: 0.32,
      roughness: 0.06,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  glass.renderOrder = 3;
  const w = mesh(new THREE.CylinderGeometry(0.1, 0.1, 1, 28).translate(0, 0.5, 0), paint('#3f93c9', 0.15), 0, 0.012);
  const box = paint('#8a5a33');
  const top = new THREE.Group();
  top.position.y = 0.46;
  top.add(glass, w);
  g.add(top, mesh(new THREE.BoxGeometry(0.5, 0.05, 0.5), box, 0, 0.435));
  for (const x of [-0.2, 0.2]) for (const z of [-0.2, 0.2]) g.add(mesh(new THREE.BoxGeometry(0.05, 0.42, 0.05), box, x, 0.21, z));
  g.userData.water = w;
  return g;
}
export const createView: ViewFactory<BoumSim> = async (ctx, sim) => {
  const root = ctx.root,
    acts = await Promise.all(castList(ctx.cfg, 6).map((id, i) => ctx.actor(id, i < 2)));
  acts.forEach((a) => root.add(a.group));
  const run = acts.slice(0, 2),
    friends = acts.slice(2);
  bystanders(
    friends,
    [
      [-1.9, -2.6],
      [0.3, -2.7],
      [2.3, -2.5],
      [4.9, -1.9],
    ],
    v3(0, 0.9, 0),
  );
  const drops = new Bits(90, new THREE.SphereGeometry(0.018, 8, 6), paint('#8fd0ea', 0.1), 0.7);
  root.add(drops.mesh);
  const lanes = run.map((a, i) => {
    const b = bucket(),
      q = bottle(),
      stream = mesh(new THREE.CylinderGeometry(0.011, 0.007, 1, 8).translate(0, -0.5, 0), paint('#8fd0ea', 0.1));
    b.position.set(BOUM.from - 0.62, 0, Z[i]);
    q.position.set(BOUM.to + 0.5, 0, Z[i]);
    stream.visible = false;
    root.add(b, q, stream);
    a.teleport(BOUM.from, Z[i], -Math.PI / 2).play('ready', { fade: 0 });
    return { q, stream, reach: new Reach(a), bend: 0, level: 0, x: BOUM.from as number, stumble: 0 };
  });
  root.add(
    chalk(BOUM.from + 0.25, -1.6, BOUM.from + 0.25, 1.6, 0.06),
    chalk(BOUM.to - 0.15, -1.6, BOUM.to - 0.15, 1.6, 0.06),
    chalk(BOUM.from + 0.25, 0, BOUM.to - 0.15, 0, 0.03, '#f6ead8', 0.35),
  );
  const you = groundRing(0.3, 0.37, '#ffd24a', 0.95);
  root.add(you);
  let over = false;
  const head = v3(),
    f = v3();
  return {
    events(ev) {
      for (const e of ev) {
        const a = e.p !== undefined && e.p >= 0 ? run[e.p] : null,
          L = e.p !== undefined && e.p >= 0 ? lanes[e.p] : null;
        if (e.type === 'spill' || e.type === 'cough') {
          a!.joint('head', head);
          const big = e.type === 'cough';
          drops.burst(
            head.add(v3(Math.sin(a!.yaw) * 0.14, 0.03, 0)),
            big ? 34 : 9,
            v3(Math.sin(a!.yaw) * 1.2, 0.6, 0),
            big ? 2.6 : 1.4,
          );
          a!.mood = 'oh';
        } else if (e.type === 'stumble') L!.stumble = 1;
        else if (e.type === 'gulp' || e.type === 'poured') a!.mood = 'focus';
        else if (e.type === 'win') {
          over = true;
          run.forEach((q, i) => {
            q.play(e.p === i || e.p === -1 ? 'cheer' : 'laugh', { fade: 0.2 });
            q.mood = 'laugh';
          });
          if (a) ctx.world.celebrate(a.pos.x, 1.9, a.pos.z);
        } else if (e.type === 'brace') over = false;
      }
    },
    update(dt) {
      const s = sim.snapshot();
      s.c.forEach((c, i) => {
        const a = run[i],
          L = lanes[i],
          moving = c.st === 'go' || c.st === 'back',
          dir = c.st === 'go' || c.st === 'pour' ? 1 : -1;
        L.x += (c.x - L.x) * damp(28, dt);
        if (Math.abs(c.x - L.x) > 2) L.x = c.x;
        a.pos.set(L.x, 0, Z[i]);
        L.stumble *= Math.exp(-4 * dt);
        if (over) {
          a.modify = null;
          L.reach.rest(dt);
          L.stream.visible = false;
          a.turnTo(0, dt);
        } else {
          a.turnTo((dir * Math.PI) / 2, dt, 9);
          if (moving) a.walk(0.15);
          else if (a.current !== 'ready') a.play('ready', { fade: 0.2 });
          const down = c.st === 'sip' ? 1 : 0;
          L.bend += (down - L.bend) * damp(8, dt);
          const b = L.bend,
            pour = c.st === 'pour' ? 1 : 0,
            st = L.stumble;
          a.modify = (p) => {
            p[P.sp] += b * 50 + pour * 24 + st * 18;
            p[P.hd] += -b * 14 + pour * 12 + (moving && c.mouth > 0 ? -7 : 0);
            p[P.hip + 1] -= b * 0.13;
            p[P.hip + 2] -= b * 0.14;
          };
          if (c.st === 'sip') {
            L.reach.to('L', 0.2, 0.66, 0.42, 1, dt);
            L.reach.to('R', -0.2, 0.66, 0.42, 1, dt);
          } else if (pour) {
            L.reach.to('L', 0.1, 0.78, 0.4, 1, dt);
            L.reach.to('R', -0.1, 0.78, 0.4, 1, dt);
          } else L.reach.rest(dt);
        }
        a.update(dt);
        a.joint('head', head);
        const w = L.q.userData.water as THREE.Mesh;
        L.level += (c.bottle / BOUM.bottle - L.level) * damp(12, dt);
        w.scale.y = Math.max(0.001, L.level * 0.4);
        const flows = !over && c.st === 'pour' && (sim.hand(i) ? c.mouth < 0.999 && c.bottle > 0 : true) && c.mouth > 0;
        L.stream.visible = flows;
        if (flows) {
          f.set(head.x + 0.13, head.y + 0.02, head.z);
          const to = v3(L.q.position.x, 0.98, L.q.position.z);
          L.stream.position.copy(f);
          L.stream.scale.y = f.distanceTo(to);
          L.stream.quaternion.setFromUnitVectors(v3(0, -1, 0), to.sub(f).normalize());
        }
      });
      you.visible = !ctx.demo && !over;
      you.position.set(run[sim.eyes].pos.x, 0.014, Z[sim.eyes]);
      friends.forEach((q) => {
        q.lookAt = run[0].pos.clone().setY(1.2);
        q.update(dt);
      });
      drops.update(dt);
    },
    shot(portrait): Shot {
      const x = run[sim.eyes].pos.x;
      return portrait
        ? { at: v3(x * 0.85, 0.8, 0), yaw: 0.22, pitch: 0.26, w: 3.3, h: 2.6, fov: 38, ease: 3 }
        : { at: v3(x * 0.16, 0.72, 0), yaw: 0.06, pitch: 0.24, w: 8.7, h: 2.6, fov: 32 };
    },
    dispose() {
      acts.forEach((a) => a.dispose());
    },
  } satisfies GameView;
};
