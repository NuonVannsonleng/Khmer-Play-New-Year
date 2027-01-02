import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CLIPS, type ClipName, IDLES, locomotion, strideFor } from './clips';
import { type Pose, POSE_SIZE, P, lerpPose, sampleClip } from './pose';
import { type HandGoal, Rig } from './rig';
import { characterMaterial, eyeMaterial } from './materials';

export type Mood = 'calm' | 'grin' | 'laugh' | 'oh' | 'sad' | 'focus' | 'smirk';
const MOODS: Record<Mood, Record<string, number>> = {
  calm: { grin: 0.28 },
  grin: { grin: 1, browUp: 0.25 },
  laugh: { laugh: 1, browUp: 0.5 },
  oh: { oh: 1, browUp: 1 },
  sad: { sad: 1, browSad: 0.9 },
  focus: { browAngry: 0.75, grin: 0.1 },
  smirk: { grin: 0.62, browAngry: 0.4 },
};
interface Node {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
}
const V = THREE.Vector3;
const a = new V(),
  b = new V(),
  c = new V(),
  d = new V(),
  q0 = new THREE.Quaternion(),
  q1 = new THREE.Quaternion(),
  UP = new V(0, 1, 0);
let sharedBody: THREE.Material | null = null,
  sharedFace: THREE.Material | null = null,
  sharedEyes: THREE.Material | null = null;
export const resetSharedMaterials = () => {
  for (const m of [sharedBody, sharedFace, sharedEyes]) m?.dispose();
  sharedBody = sharedFace = sharedEyes = null;
};

/** One on-stage person. Scenes set position/yaw and an action; the actor handles blending, gaze, blinks and follow-through. */
export class Actor {
  readonly group = new THREE.Group();
  readonly rig: Rig;
  readonly id: string;
  yaw = 0;
  mood: Mood = 'calm';
  lookAt: THREE.Vector3 | null = null;
  lookWeight = 1;
  timeScale = 1;
  breathing = 1;
  readonly goals: { L: HandGoal | null; R: HandGoal | null } = { L: null, R: null };
  /** Last-chance pose edit, called after clip blending. */
  modify: ((p: Pose, t: number) => void) | null = null;
  private out: Pose = new Float32Array(POSE_SIZE);
  private from: Pose = new Float32Array(POSE_SIZE);
  private tgt: Pose = new Float32Array(POSE_SIZE);
  private action: ClipName | 'walk';
  private at = 0;
  private fade = 1;
  private fadeDur = 0.2;
  private next: { clip: ClipName; fade: number } | null = null;
  private speedMul = 1;
  private phase: number;
  private speed = 0;
  private vx = 0;
  private vz = 0;
  /** face one way while travelling another */ strafe = false;
  private lastPos = new V();
  private hasLast = false;
  sneak = 0;
  private blinkT: number;
  private blink = 0;
  private head = { yaw: 0, pitch: 0, eyeYaw: 0, eyePitch: 0 };
  private face?: THREE.SkinnedMesh;
  private close: THREE.SkinnedMesh[] = [];
  private far: THREE.SkinnedMesh[] = [];
  private moodW: Record<string, number> = {};
  private chains: {
    bones: string[];
    nodes: Node[];
    lens: number[];
    rest: THREE.Vector3[];
    stiff: number;
    damp: number;
    grav: number;
    kind: 'hair' | 'sash';
  }[] = [];
  private seed: number;
  private springsReady = false;
  wind = new V();
  /** things from the shop, by name */ readonly worn = new Map<string, THREE.Object3D>();

  constructor(
    gltf: GLTF,
    id: string,
    private opts: { shadows?: boolean; seed?: number; light?: boolean } = {},
  ) {
    this.id = id;
    this.seed = opts.seed ?? id.length * 7.13 + id.charCodeAt(0);
    this.phase = (this.seed * 0.37) % 1;
    this.blinkT = 1 + (this.seed % 3);
    const o = cloneSkinned(gltf.scene);
    this.group.add(o);
    this.group.name = `actor-${id}`;
    o.traverse((n) => {
      const m = n as THREE.SkinnedMesh;
      if (m.isMesh) this.dress(m, !!opts.light);
    });
    this.rig = new Rig(o);
    this.action = IDLES[id] ?? 'idle';
    sampleClip(CLIPS[this.action], 0, this.out);
    this.at = this.seed % 3;
    const B = this.rig.bind,
      chain = (bones: string[], end: THREE.Vector3, stiff: number, damp: number, grav: number, kind: 'hair' | 'sash') => {
        const pts = [...bones.map((n) => B[n]), end];
        this.chains.push({
          bones,
          nodes: bones.map(() => ({ pos: new V(), prev: new V() })),
          lens: bones.map((_, i) => pts[i].distanceTo(pts[i + 1])),
          rest: bones.map((_, i) => pts[i + 1].clone().sub(pts[i]).normalize()),
          stiff,
          damp,
          grav,
          kind,
        });
      };
    if (id === 'dara' || id === 'maly')
      chain(['hair1', 'hair2', 'hair3'], B.hair3.clone().add(new V(0, -0.14, -0.02)), id === 'dara' ? 26 : 18, 3.6, 3.2, 'hair');
    else if (id === 'vannak' || id === 'sreypov')
      chain(['hair2', 'hair3'], B.hair3.clone().add(new V(0.02, id === 'vannak' ? 0.03 : -0.06, 0.01)), 95, 8, 0, 'hair');
    if (id === 'dara') chain(['sash1', 'sash2', 'sash3'], B.sash3.clone().add(new V(0.01, -0.13, 0)), 16, 3.2, 6, 'sash');
  }
  private dress(m: THREE.SkinnedMesh, light: boolean) {
    m.castShadow = this.opts.shadows ?? true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    (light ? this.far : this.close).push(m);
    if (m.name === 'body') m.material = sharedBody ??= characterMaterial();
    else if (m.name === 'eyes') {
      m.material = sharedEyes ??= eyeMaterial();
      m.castShadow = false;
    } else if (m.name === 'face') {
      m.material = sharedFace ??= characterMaterial({ face: true });
      m.castShadow = false;
      this.face = m;
      m.morphTargetInfluences = [...(m.morphTargetInfluences ?? [])];
    } else {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat.map) {
        mat.map.wrapS = mat.map.wrapT = THREE.RepeatWrapping;
        mat.map.anisotropy = 4;
      }
    }
  }
  /** Give the same bones another body: the detailed one, or the light one for when they are far away. */
  attach(gltf: GLTF, light: boolean) {
    const own = (this.close[0] ?? this.far[0]) as THREE.SkinnedMesh,
      bones = new Map(own.skeleton.bones.map((b) => [b.name, b])),
      list: THREE.SkinnedMesh[] = [];
    gltf.scene.traverse((n) => {
      if ((n as THREE.SkinnedMesh).isSkinnedMesh) list.push(n as THREE.SkinnedMesh);
    });
    for (const q of list) {
      const m = new THREE.SkinnedMesh(q.geometry, q.material);
      m.name = q.name;
      m.morphTargetDictionary = q.morphTargetDictionary;
      m.morphTargetInfluences = q.morphTargetInfluences && [...q.morphTargetInfluences];
      m.bind(
        new THREE.Skeleton(
          q.skeleton.bones.map((b) => bones.get(b.name)!),
          q.skeleton.boneInverses,
        ),
        q.bindMatrix,
      );
      this.dress(m, light);
      own.parent!.add(m);
    }
    this.show(this.shown);
  }
  get hasClose() {
    return this.close.length > 0;
  }
  private shown: 'close' | 'far' | 'none' = 'close';
  /** Pick the body that is drawn. */
  show(k: 'close' | 'far' | 'none') {
    this.shown = k;
    const far = (k === 'far' && this.far.length > 0) || !this.close.length;
    this.group.visible = k !== 'none';
    for (const m of this.close) m.visible = !far && !(this.bare && m.name === 'krama');
    for (const m of this.far) m.visible = far && !(this.bare && m.name === 'krama');
  }
  /** Leave off the scarf someone always wears, to make room for another. */
  strip(on: boolean) {
    if (on === this.bare) return;
    this.bare = on;
    this.show(this.shown);
  }
  private bare = false;
  get pos() {
    return this.group.position;
  }
  get current() {
    return this.action;
  }
  get time() {
    return this.at;
  }
  /** Crossfade to a clip. Calling again with the running looped clip is a no-op unless restart is set. */
  play(
    name: ClipName,
    o: { fade?: number; then?: ClipName; thenFade?: number; restart?: boolean; speed?: number; at?: number } = {},
  ) {
    if (this.action === name && !o.restart) {
      this.speedMul = o.speed ?? this.speedMul;
      return this;
    }
    this.begin(o.fade ?? 0.18);
    this.action = name;
    this.at = o.at ?? (CLIPS[name].loop ? (this.seed * 1.7) % CLIPS[name].dur : 0);
    this.speedMul = o.speed ?? 1;
    this.next = o.then ? { clip: o.then, fade: o.thenFade ?? 0.25 } : null;
    return this;
  }
  idle(fade = 0.3) {
    return this.play(IDLES[this.id] ?? 'idle', { fade });
  }
  /** Distance-driven walk/run. Set the position each frame; stride follows travel. */
  walk(fade = 0.18) {
    if (this.action !== 'walk') {
      this.begin(fade);
      this.action = 'walk';
      this.next = null;
    }
    return this;
  }
  private begin(f: number) {
    this.from.set(this.out);
    this.fade = f > 0 ? 0 : 1;
    this.fadeDur = Math.max(f, 1e-4);
  }
  teleport(x: number, z: number, yaw: number, y = 0) {
    this.group.position.set(x, y, z);
    this.yaw = yaw;
    this.group.rotation.y = yaw;
    this.hasLast = false;
    this.springsReady = false;
    return this;
  }
  face2(x: number, z: number, dt: number, rate = 10) {
    this.turnTo(Math.atan2(x - this.pos.x, z - this.pos.z), dt, rate);
  }
  turnTo(yaw: number, dt: number, rate = 10) {
    const k = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    this.yaw += k * (1 - Math.exp(-rate * dt));
  }
  toLocal(w: THREE.Vector3, out: THREE.Vector3) {
    return out.copy(w).sub(this.group.position).applyAxisAngle(UP, -this.yaw);
  }
  toWorld(l: THREE.Vector3, out: THREE.Vector3) {
    return out.copy(l).applyAxisAngle(UP, this.yaw).add(this.group.position);
  }
  /** World-space palm centre of a hand, valid after update(). */
  hand(s: 'L' | 'R', out: THREE.Vector3, along?: number, off?: number) {
    return this.toWorld(this.rig.palm(s, out, along, off), out);
  }
  joint(n: string, out: THREE.Vector3) {
    return this.toWorld(out.copy(this.rig.p[n]), out);
  }

  update(dtIn: number) {
    const dt = Math.min(dtIn, 0.05) * this.timeScale;
    this.at += dt * this.speedMul;
    this.group.rotation.y = this.yaw;
    a.copy(this.group.position);
    const v = this.hasLast && dt > 1e-5 ? Math.hypot(a.x - this.lastPos.x, a.z - this.lastPos.z) / dt : 0;
    this.speed += (Math.min(v, 7) - this.speed) * (1 - Math.exp(-14 * dt));
    const moved = v * dt;
    if (this.hasLast && dt > 1e-5) {
      const k = 1 - Math.exp(-12 * dt);
      this.vx += ((a.x - this.lastPos.x) / dt - this.vx) * k;
      this.vz += ((a.z - this.lastPos.z) / dt - this.vz) * k;
    }
    this.lastPos.copy(a);
    this.hasLast = true;
    if (this.action === 'walk') {
      this.phase += moved / strideFor(this.speed);
      locomotion(this.phase, this.speed, this.tgt, { sneak: this.sneak });
      if (this.strafe && this.speed > 0.15) this.turnFeet();
    } else {
      const cl = CLIPS[this.action];
      sampleClip(cl, this.at, this.tgt);
      if (!cl.loop && this.next && this.at >= cl.dur) {
        const n = this.next;
        this.play(n.clip, { fade: n.fade });
      }
    }
    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + dt / this.fadeDur);
      const k = this.fade * this.fade * (3 - 2 * this.fade);
      lerpPose(this.from, this.tgt, k, this.out);
    } else this.out.set(this.tgt);
    const t = this.at + this.seed;
    this.out[P.sp] += Math.sin(t * 1.7) * 0.9 * this.breathing;
    this.out[P.lcl] += Math.sin(t * 1.7) * 1.1 * this.breathing;
    this.out[P.rcl] += Math.sin(t * 1.7) * 1.1 * this.breathing;
    this.modify?.(this.out, this.at);
    this.updateGaze(dt);
    this.updateFace(dt);
    this.rig.solve(this.out, this.head, this.blink, this.goals);
    this.updateSprings(dt);
    this.rig.apply();
  }
  get velocity() {
    return this.speed;
  }
  /** Point the stride along the real travel direction while the chest keeps facing its target. */
  private turnFeet() {
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw),
      fx = this.vx * s + this.vz * c,
      rx = this.vx * c - this.vz * s,
      l = Math.hypot(fx, rx) || 1,
      t = this.tgt;
    for (const o of [P.lf, P.rf]) {
      const z = t[o + 2];
      t[o + 2] = (z * fx) / l;
      t[o] += ((z * rx) / l) * 0.85;
      t[o + 4] *= Math.abs(fx) / l;
    }
  }
  private updateGaze(dt: number) {
    let yaw = 0,
      pitch = 0;
    const h = this.head;
    if (this.lookAt && this.lookWeight > 0) {
      const l = this.toLocal(this.lookAt, a),
        hp = this.rig.p.head;
      const bodyYaw = (this.out[P.hipR + 1] + this.out[P.sp + 1] + this.out[P.hd + 1]) * (Math.PI / 180),
        bodyPitch = (this.out[P.hipR] + this.out[P.sp] + this.out[P.hd]) * (Math.PI / 180);
      yaw = Math.atan2(l.x - hp.x, l.z - hp.z) - bodyYaw;
      yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      pitch = -Math.atan2(l.y - hp.y - 0.09, Math.hypot(l.x - hp.x, l.z - hp.z)) - bodyPitch;
      yaw = Math.max(-1.35, Math.min(1.35, yaw)) * this.lookWeight;
      pitch = Math.max(-0.75, Math.min(0.7, pitch)) * this.lookWeight;
    }
    const k = 1 - Math.exp(-7.5 * dt),
      e = 1 - Math.exp(-30 * dt);
    h.yaw += (yaw * 0.78 - h.yaw) * k;
    h.pitch += (pitch * 0.75 - h.pitch) * k; // eyes arrive first, head follows
    const drift = this.lookAt ? 0 : Math.sin(this.at * 0.7 + this.seed * 3) * 0.16;
    h.eyeYaw += (Math.max(-0.5, Math.min(0.5, yaw - h.yaw + drift)) - h.eyeYaw) * e;
    h.eyePitch += (Math.max(-0.3, Math.min(0.3, pitch - h.pitch)) - h.eyePitch) * e;
    this.blinkT -= dt;
    if (this.blinkT < 0) this.blinkT = 1.6 + (Math.sin(this.at * 91.7 + this.seed * 13) + 1) * 2.1;
    const bt = this.blinkT;
    this.blink = bt < 0.16 ? Math.sin((1 - bt / 0.16) * Math.PI) : 0;
  }
  private updateFace(dt: number) {
    const f = this.face;
    if (!f?.morphTargetDictionary || !f.morphTargetInfluences) return;
    const m = MOODS[this.mood],
      k = 1 - Math.exp(-13 * dt);
    for (const [n, i] of Object.entries(f.morphTargetDictionary)) {
      const w = (this.moodW[n] ?? 0) + ((m[n] ?? 0) - (this.moodW[n] ?? 0)) * k;
      this.moodW[n] = w;
      f.morphTargetInfluences[i] = w;
    }
    if (this.mood === 'laugh' || this.mood === 'grin') this.blink = Math.max(this.blink, this.mood === 'laugh' ? 0.32 : 0.1);
  }
  private updateSprings(dt: number) {
    const r = this.rig,
      first = !this.springsReady;
    this.springsReady = true;
    const steps = Math.max(1, Math.ceil(dt / 0.018)),
      h = dt / steps;
    for (const ch of this.chains) {
      const thighUp = ch.kind === 'sash' ? Math.max(0, b.set(0, 0, 1).dot(c.copy(r.p.shinL).sub(r.p.thighL).normalize())) : 0;
      for (let i = 0; i < ch.bones.length; i++) {
        const n = ch.bones[i],
          pn = r.parent[n],
          base = this.toWorld(r.fkPublic(n), a),
          rest = b.copy(ch.rest[i]).applyQuaternion(r.g[pn]);
        if (ch.kind === 'sash') {
          rest.copy(ch.rest[i]).applyQuaternion(r.g.hips);
          rest.y = Math.min(rest.y, -0.35);
          rest.z += thighUp * 1.5;
          rest.x += thighUp * 0.25;
          rest.normalize();
        }
        rest.applyAxisAngle(UP, this.yaw);
        const nd = ch.nodes[i],
          L = ch.lens[i];
        if (first) {
          nd.pos.copy(base).addScaledVector(rest, L);
          nd.prev.copy(nd.pos);
        }
        for (let s = 0; s < steps; s++) {
          d.subVectors(nd.pos, nd.prev).multiplyScalar(Math.exp(-ch.damp * h));
          const ml = d.length();
          if (ml > 0.35) d.multiplyScalar(0.35 / ml);
          nd.prev.copy(nd.pos);
          nd.pos.add(d);
          c.copy(base)
            .addScaledVector(rest, L)
            .sub(nd.pos)
            .multiplyScalar(ch.stiff * h * h * (1 + i * 0.1));
          nd.pos.add(c);
          nd.pos.y -= ch.grav * h * h * (ch.kind === 'sash' ? 1 : 0.8);
          nd.pos.addScaledVector(this.wind, h * h);
          d.subVectors(nd.pos, base).normalize();
          const cos = d.dot(rest),
            lim = ch.kind === 'sash' ? 0.35 : ch.grav === 0 ? 0.93 : 0.2;
          if (cos < lim) d.lerp(rest, Math.min(1, (lim - cos) * 1.2 + 0.05)).normalize();
          if (ch.stiff < 60 && ch.kind === 'hair') {
            const fx = Math.sin(this.yaw),
              fz = Math.cos(this.yaw),
              f = d.x * fx + d.z * fz;
            if (f > -0.12) {
              d.x -= fx * (f + 0.12);
              d.z -= fz * (f + 0.12);
              d.normalize();
            }
          }
          nd.pos.copy(base).addScaledVector(d, L);
        }
        d.applyAxisAngle(UP, -this.yaw);
        rest.applyAxisAngle(UP, -this.yaw);
        const bindDir = c
          .copy(ch.rest[i])
          .applyQuaternion(
            r.g[pn === 'hair1' || pn === 'hair2' || pn.startsWith('sash') ? (ch.kind === 'hair' ? 'head' : 'hips') : pn],
          );
        q0.setFromUnitVectors(bindDir, d);
        r.g[n].copy(q0.multiply(q1.copy(r.g[ch.kind === 'hair' ? 'head' : 'hips'])));
      }
    }
  }
  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) m.skeleton.dispose();
    });
  }
}
