import * as THREE from 'three';
import type { Actor } from '@/scene/actor';
import { groundRing, redWeave } from '@/scene/props';
import { type GameView, type Shot, type ViewFactory, damp, disposeTree, v3 } from '@/scene/view';
import { roles } from './rules';
import type { SdaechSim } from './sim';

const POSES = ['poseUp', 'poseLeft', 'poseRight', 'poseDown'] as const;
export { roles };
function seat() {
  const g = new THREE.Group(),
    wood = new THREE.MeshStandardMaterial({ color: '#6b3a22', roughness: 0.7 }),
    gold = new THREE.MeshStandardMaterial({ color: '#b98a35', roughness: 0.45, metalness: 0.25 }),
    cloth = new THREE.MeshStandardMaterial({ map: redWeave(), roughness: 0.95 });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rz = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.rotation.z = rz;
    o.castShadow = o.receiveShadow = true;
    g.add(o);
    return o;
  };
  add(new THREE.BoxGeometry(0.66, 0.06, 0.56), wood, 0, 0.44, -0.06);
  add(new THREE.BoxGeometry(0.58, 0.05, 0.48), cloth, 0, 0.485, -0.05);
  for (const x of [-0.28, 0.28]) {
    for (const z of [-0.29, 0.17]) add(new THREE.CylinderGeometry(0.03, 0.022, 0.43, 10), wood, x, 0.215, z);
    add(new THREE.CylinderGeometry(0.026, 0.03, 0.72, 10), wood, x * 1.04, 0.8, -0.3);
    add(new THREE.SphereGeometry(0.045, 14, 10), gold, x * 1.04, 1.18, -0.3);
  }
  for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(0.045, 0.5, 0.02), wood, -0.18 + i * 0.09, 0.78, -0.3);
  add(new THREE.TorusGeometry(0.3, 0.03, 8, 24, Math.PI), wood, 0, 1.03, -0.3).scale.y = 0.62;
  return g;
}
export const createView: ViewFactory<SdaechSim> = async (ctx, sim) => {
  const root = ctx.root,
    pl = ctx.cfg.players,
    R = roles(pl),
    main = ctx.cfg.variant === 'main',
    party = sim.party,
    echo = sim.echo;
  const ids = main
    ? [...pl.slice(0, 2).map((p) => p.avatar), R.king, ...R.three]
    : echo
      ? [pl[0].avatar, pl[1]?.avatar ?? R.three[0], R.king, ...R.three.slice(0, 2)]
      : [...pl.map((p) => p.avatar), ...R.three.slice(0, Math.max(0, 4 - pl.length))];
  const acts = await Promise.all(ids.map((id, i) => ctx.actor(id, i < 3)));
  acts.forEach((a) => root.add(a.group));
  const throne = seat();
  throne.position.set(0, 0, -1.1);
  root.add(throne);
  const spot = groundRing(0.42, 0.47, '#f6ead8', 0.7);
  spot.position.set(0, 0.012, 0.75);
  root.add(spot);
  // two framed boards hold the secret and the person who stepped out, covered until the King speaks
  const boards = main
    ? [-1, 1].map((s) => {
        const g = new THREE.Group(),
          frame = new THREE.Mesh(
            new THREE.BoxGeometry(0.64, 0.74, 0.05),
            new THREE.MeshStandardMaterial({ color: '#5a2f1c', roughness: 0.7 }),
          ),
          pic = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.64), new THREE.MeshStandardMaterial({ roughness: 0.9 })),
          cover = new THREE.Mesh(
            new THREE.PlaneGeometry(0.66, 0.78, 10, 14),
            new THREE.MeshStandardMaterial({ map: redWeave(), roughness: 0.95, side: THREE.DoubleSide }),
          );
        pic.position.z = 0.028;
        const cp = cover.geometry.attributes.position;
        for (let i = 0; i < cp.count; i++) cp.setZ(i, 0.045 + Math.sin(cp.getX(i) * 26) * 0.01 * (0.6 - cp.getY(i)));
        const uv = cover.geometry.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3.2, uv.getY(i) * 3.8);
        cover.geometry.computeVertexNormals();
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 1.75, 10), frame.material);
        post.position.set(s * 0.1, -0.87, -0.06);
        post.castShadow = true;
        g.add(post);
        frame.castShadow = true;
        g.add(frame, pic, cover);
        g.position.set(s * 0.43, 1.78, -1.62);
        g.rotation.x = 0.1;
        g.scale.setScalar(0.92);
        root.add(g);
        return { g, pic: pic.material as THREE.MeshStandardMaterial, cover, up: 0 };
      })
    : [];
  const KX = 0,
    KZ = -1.06,
    KY = 0;
  let seatOf = -1,
    whisper = 0;
  const px = ctx.narrow() ? 1.62 : 1.95,
    P0: [number, number, number] = [-px, ctx.narrow() ? 0.15 : -0.1, 0.95],
    P1: [number, number, number] = [px, ctx.narrow() ? 0.15 : -0.1, -0.95];
  const line = (i: number): [number, number, number] => [1.35 + i * 0.62, 0.95 - i * 0.1, -1.0 - i * 0.1];
  const home = new Map<Actor, [number, number, number]>(),
    t3 = v3();
  const go = (a: Actor, x: number, z: number, yaw: number, dt: number, speed = 1.7) => {
    const d = Math.hypot(x - a.pos.x, z - a.pos.z);
    if (d > 0.04) {
      const st = Math.min(d, speed * dt);
      a.pos.x += ((x - a.pos.x) / d) * st;
      a.pos.z += ((z - a.pos.z) / d) * st;
      a.turnTo(Math.atan2(x - a.pos.x, z - a.pos.z), dt, 9);
      a.walk(0.2);
      return false;
    }
    a.turnTo(yaw, dt, 9);
    return true;
  };
  if (main) {
    const [p0, p1, k, ...c] = acts;
    home.set(p0, P0);
    home.set(p1, P1);
    k.teleport(KX, KZ, KY).play('king', { fade: 0 });
    c.forEach((a, i) => home.set(a, [[-1.28, -0.68, 1.0][i], -1.75, [0.2, 0.1, -0.15][i]]));
  } else if (echo) {
    const [me, bot, k, ...c] = acts;
    home.set(me, [0.75, 0.75, 0]);
    home.set(bot, [-0.75, 0.55, 0]);
    k.teleport(KX, KZ, KY).play('king', { fade: 0 });
    c.forEach((a, i) => home.set(a, [i ? 2.2 : -2.2, -0.9, i ? -0.5 : 0.5]));
  }
  home.forEach(([x, z, y], a) => a.teleport(x, z, y).idle(0));
  void line;
  const PX = -0.72;
  if (party) spot.position.set(PX, 0.012, 0.6);
  const arrange = (king: number, performer: number) => {
    const n = acts.length,
      others = acts.map((_, i) => i).filter((i) => i !== king && i !== performer);
    acts[king].teleport(KX, KZ, KY).play('king', { fade: 0 });
    home.clear();
    home.set(acts[performer], [PX, 0.6, 0.15]);
    others.forEach((i, k) => {
      const s = k % 2 ? 1 : -1,
        r = Math.floor(k / 2);
      home.set(acts[i], [s * (1.45 + r * 0.7), -0.55 + r * 0.55, -s * 0.7]);
    });
    void n;
  };
  if (party) {
    arrange(0, 1);
    home.forEach(([x, z, y], a) => a.teleport(x, z, y).idle(0));
    seatOf = 0;
  }
  let poseT = 9,
    poseWho: Actor | null = null;
  return {
    events(ev) {
      const s = sim.snapshot();
      for (const e of ev) {
        if (e.type === 'whisper') whisper = 0.01;
        else if (e.type === 'match' || e.type === 'nomatch') {
          if (main) {
            const k = acts[2];
            k.play('kingReveal', { fade: 0.15 });
            k.mood = 'laugh';
            const w = acts[e.p!],
              l = acts[1 - e.p!];
            w.play('cheer', { fade: 0.2 });
            w.mood = 'laugh';
            l.play('sheepish', { fade: 0.25 });
            l.mood = 'grin';
            acts.slice(3).forEach((a, i) => {
              if (i !== s.stepped) a.play('clapLoop', { fade: 0.25 });
              a.mood = 'laugh';
            });
            ctx.world.celebrate(w.pos.x, 1.7, w.pos.z);
          } else if (echo) {
            acts.slice(2).forEach((a, i) => {
              if (i) a.play(e.type === 'match' ? 'cheer' : 'clapLoop', { fade: 0.2 });
              a.mood = 'laugh';
            });
            acts[0].play(e.type === 'match' ? 'cheer' : 'laugh', { fade: 0.25 });
            acts[0].mood = 'laugh';
            if (e.type === 'match') ctx.world.celebrate(0.75, 1.8, 0.75);
          } else {
            home.forEach((_, a) => {
              if (a !== acts[s.performer]) {
                a.play(e.type === 'match' ? 'cheer' : 'clapLoop', { fade: 0.2 });
                a.mood = 'laugh';
              }
            });
            acts[s.performer].play(e.type === 'match' ? 'cheer' : 'laugh', { fade: 0.2 });
            acts[s.performer].mood = 'laugh';
            if (e.type === 'match') ctx.world.celebrate(PX, 1.8, 0.6);
          }
        } else if (e.type === 'pose') {
          poseWho = acts[e.p!];
          poseWho.play(POSES[e.i!], { fade: 0.08, restart: true });
          poseWho.mood = e.flag === false ? 'oh' : 'grin';
          poseT = 0;
        } else if (e.type === 'decree') {
          acts[s.performer].play('present', { fade: 0.2 });
          acts[s.performer].mood = 'laugh';
        }
      }
    },
    update(dt) {
      const s = sim.snapshot();
      poseT += dt;
      if (whisper) whisper += dt;
      if (main) {
        const [p0, p1, king, ...c] = acts,
          pred = acts[s.predictor],
          early = s.phase === 'pick' || s.phase === 'intro' || s.phase === 'step';
        if (s.phase === 'pick' && s.pt < 0.1) {
          whisper = 0;
          acts.forEach((a) => (a.mood = 'calm'));
          king.play('king', { fade: 0.3 });
        }
        for (const a of [p0, p1]) {
          const h = home.get(a)!,
            goK = a === pred && whisper > 0 && whisper < 2.1;
          if (goK) {
            const sx = s.predictor ? 1 : -1;
            if (go(a, sx * 0.62, -0.72, Math.atan2(-sx * 0.62, -0.36), dt, 2.6)) {
              if (sx < 0) a.play('whisper', { fade: 0.25 });
              else a.play('whisper', { fade: 0.25 });
              king.play('kingListen', { fade: 0.3 });
              king.mood = 'smirk';
            }
          } else if (s.phase !== 'reveal' || s.match === null) {
            if (go(a, h[0], h[1], h[2], dt, 2.4)) a.idle(0.3);
          }
        }
        if (whisper > 2.1) {
          whisper = 0;
          king.play('king', { fade: 0.35 });
        }
        c.forEach((a, i) => {
          const h = home.get(a)!,
            out = s.stepped === i && s.phase === 'reveal';
          const ok = out ? go(a, -1.0, 0.05, 0.25, dt, 2.5) : go(a, h[0], h[1], h[2], dt, 2.2);
          if (ok && a.current === 'walk') {
            if (out) a.play('present', { fade: 0.2, then: 'laugh' });
            else a.idle(0.3);
          }
          a.lookAt = out ? null : early ? null : king.joint('head', v3());
        });
        const open = s.phase === 'reveal' && s.match !== null;
        boards.forEach((b, k) => {
          const id = k === 0 ? s.secret : s.stepped;
          if (open && id !== null) {
            const tex = ctx.portrait(R.three[id]);
            if (b.pic.map !== tex) {
              b.pic.map = tex;
              b.pic.needsUpdate = true;
            }
          }
          b.up += ((open && s.pt > 1.2 + k * 0.25 ? 1 : 0) - b.up) * damp(7, dt);
          b.cover.position.y = b.up * 0.95;
          b.cover.rotation.x = -b.up * 0.9;
          b.cover.visible = b.up < 0.97;
        });
        p0.lookAt = p1.lookAt = king.joint('head', t3.clone());
        king.lookAt = s.phase === 'reveal' && s.stepped !== null ? c[s.stepped].joint('head', v3()) : null;
      } else if (party) {
        if (seatOf !== s.round && (s.phase === 'decree' || s.phase === 'perform')) {
          seatOf = s.round;
          arrange(s.king, s.performer);
          home.forEach(([x, z, y], a) => a.teleport(x, z, y).idle(0));
          acts.forEach((a) => (a.mood = 'calm'));
        }
        home.forEach((h, a) => {
          a.turnTo(h[2], dt);
          if (a !== acts[s.performer]) a.lookAt = v3(PX, 1.3, 0.6);
        });
        acts[s.king].lookAt = v3(PX, 1.3, 0.6);
        const p = acts[s.performer];
        if (s.phase === 'perform' && p.time > 1.6)
          p.play((['present', 'laugh', 'wave', 'clapLoop'] as const)[Math.floor(s.pt / 2) % 4], { fade: 0.3 });
      } else {
        home.forEach((h, a) => a.turnTo(h[2], dt));
        if (poseWho && poseT > 0.6 && poseWho.current.startsWith('pose')) poseWho.play('ready', { fade: 0.25 });
        if (s.phase === 'show' && s.pt < 0.1) {
          acts.forEach((a, i) => {
            if (i !== 2) a.play('ready', { fade: 0.3 });
            a.mood = 'calm';
          });
        }
        acts[0].lookAt = s.phase === 'show' ? acts[1].joint('head', v3()) : null;
      }
      acts.forEach((a) => a.update(dt));
      spot.visible = party;
    },
    shot(portrait): Shot {
      const s = sim.snapshot();
      if (main && s.phase === 'reveal' && s.pt > 1)
        return { at: v3(0, 1.12, -0.6), yaw: 0.06, pitch: 0.1, w: 3.4, h: 2.5, fov: 32, ease: 3.5 };
      if (main && s.phase === 'whisper')
        return {
          at: v3(s.predictor ? 0.25 : -0.25, 0.95, -0.9),
          yaw: s.predictor ? 0.35 : -0.35,
          pitch: 0.12,
          w: 2.5,
          h: 2.1,
          fov: 32,
          ease: 3.5,
        };
      return {
        at: v3(0, main ? 1.06 : 0.88, -0.6),
        yaw: 0.1,
        pitch: main ? 0.13 : 0.19,
        w: portrait ? 4.0 : 5.0,
        h: main ? 2.65 : 2.9,
        fov: 34,
        ease: 3.5,
      };
    },
    dispose() {
      acts.forEach((a) => a.dispose());
      boards.forEach((b) => {
        b.pic.map = null;
        disposeTree(b.g);
      });
      [throne, spot].forEach(disposeTree);
    },
  } satisfies GameView;
};
