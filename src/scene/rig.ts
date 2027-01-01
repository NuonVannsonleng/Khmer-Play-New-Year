import * as THREE from 'three';
import { P, type Pose } from './pose';

const D = Math.PI / 180,
  V = THREE.Vector3,
  Q = THREE.Quaternion;
const REF_SHOULDER_Y = 1.262,
  REF_SHOULDER_X = 0.124,
  REF_HIP = 0.86,
  REF_HIPS = 0.93;
const basisQ = (() => {
  const z = new V(),
    m = new THREE.Matrix4();
  return (dir: THREE.Vector3, pole: THREE.Vector3, out: THREE.Quaternion) => {
    const x = dir,
      y = tmpY.copy(pole).addScaledVector(dir, -pole.dot(dir));
    if (y.lengthSq() < 1e-8) y.set(0.01, 0.02, 1).addScaledVector(dir, -dir.z);
    y.normalize();
    z.crossVectors(x, y);
    return out.setFromRotationMatrix(m.makeBasis(x, y, z));
  };
})();
const tmpY = new V();

export interface HandGoal {
  pos?: THREE.Vector3;
  weight: number;
  fingers?: THREE.Vector3;
  palm?: THREE.Vector3;
  aimWeight?: number;
}
export interface Chain {
  bones: string[];
  stiffness: number;
  damping: number;
  gravity: number;
  maxAngle: number;
}

/**
 * Full-body solver. Takes a pose in character space and writes local bone rotations.
 * Bind orientations are identity, so a bone's character-space rotation is also its delta from the sculpted A-pose.
 */
export class Rig {
  readonly bones: Record<string, THREE.Bone> = {};
  readonly bind: Record<string, THREE.Vector3> = {};
  readonly parent: Record<string, string> = {};
  readonly g: Record<string, THREE.Quaternion> = {};
  readonly p: Record<string, THREE.Vector3> = {};
  readonly scaleY: number;
  readonly scaleLeg: number;
  readonly shoulderX: number;
  readonly headTop: number;
  private order: string[] = [];
  private armBind: Record<'L' | 'R', THREE.Quaternion>;
  private foreBind: Record<'L' | 'R', THREE.Quaternion>;
  private handBind: Record<'L' | 'R', THREE.Quaternion>;
  private thighBind: Record<'L' | 'R', THREE.Quaternion>;
  private shinBind: Record<'L' | 'R', THREE.Quaternion>;
  private len: Record<string, number> = {};
  private fingerAxis: Record<'L' | 'R', THREE.Vector3>;
  private palmAxis: Record<'L' | 'R', THREE.Vector3>;
  private t = Array.from({ length: 12 }, () => new V());
  private q = Array.from({ length: 8 }, () => new Q());
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  curl: Record<'L' | 'R', number[] | null> = { L: null, R: null };

  constructor(root: THREE.Object3D) {
    const top = root.getObjectByName('root')!;
    const w = new Map<string, THREE.Vector3>();
    top.traverse((o) => {
      const b = o as THREE.Bone;
      if (!b.name) return;
      const pn = b.parent?.name ?? '';
      const pw = w.get(pn);
      const pos = pw ? pw.clone().add(b.position) : new V();
      w.set(b.name, pos);
      this.bones[b.name] = b;
      this.bind[b.name] = pos;
      if (pw) this.parent[b.name] = pn;
      this.g[b.name] = new Q();
      this.p[b.name] = pos.clone();
      this.order.push(b.name);
    });
    this.scaleY = this.bind.upperArmL.y / REF_SHOULDER_Y;
    this.scaleLeg = this.bind.thighL.y / REF_HIP;
    this.shoulderX = this.bind.upperArmL.x - REF_SHOULDER_X;
    this.headTop = this.bind.head.y + 0.25;
    const len = (a: string, b: string) => (this.len[a] = this.bind[a].distanceTo(this.bind[b]));
    for (const s of ['L', 'R']) {
      len('upperArm' + s, 'foreArm' + s);
      len('foreArm' + s, 'hand' + s);
      len('thigh' + s, 'shin' + s);
      len('shin' + s, 'foot' + s);
    }
    const dir = (a: string, b: string) => this.bind[b].clone().sub(this.bind[a]).normalize(),
      back = new V(0, 0, -1),
      fwd = new V(0, 0, 1);
    const mk = (f: (s: 'L' | 'R') => THREE.Quaternion) => ({ L: f('L'), R: f('R') });
    this.armBind = mk((s) => basisQ(dir(`upperArm${s}`, `foreArm${s}`), back, new Q()).invert());
    this.foreBind = mk((s) => basisQ(dir(`foreArm${s}`, `hand${s}`), back, new Q()).invert());
    this.thighBind = mk((s) => basisQ(dir(`thigh${s}`, `shin${s}`), fwd, new Q()).invert());
    this.shinBind = mk((s) => basisQ(dir(`shin${s}`, `foot${s}`), fwd, new Q()).invert());
    const palm = (s: 'L' | 'R') => {
      const f = dir(`foreArm${s}`, `hand${s}`);
      return s === 'L'
        ? new V(0, 0, -1).cross(f).normalize()
        : f
            .clone()
            .cross(new V(0, 0, -1))
            .normalize();
    };
    this.palmAxis = { L: palm('L'), R: palm('R') };
    this.handBind = mk((s) => basisQ(dir(`foreArm${s}`, `hand${s}`), this.palmAxis[s], new Q()).invert());
    this.fingerAxis = mk2((s) => dir(`foreArm${s}`, `hand${s}`).cross(this.palmAxis[s]).normalize());
  }
  /** Map an authored reference-body point onto this body. */
  map(x: number, y: number, z: number, out: THREE.Vector3) {
    const side = Math.max(-1, Math.min(1, x / 0.12));
    return out.set(x * this.scaleY + side * this.shoulderX * 0.8, y * this.scaleY, z * this.scaleY);
  }
  private fk(n: string) {
    const pn = this.parent[n];
    return this.p[n].copy(this.bind[n]).sub(this.bind[pn]).applyQuaternion(this.g[pn]).add(this.p[pn]);
  }
  fkPublic(n: string) {
    return this.fk(n);
  }
  private eul(x: number, y: number, z: number, out: THREE.Quaternion) {
    return out.setFromEuler(this.e.set(x * D, y * D, z * D, 'YXZ'));
  }

  /** look: extra head yaw/pitch (radians, character space); goals override hands in character space. */
  solve(
    pose: Pose,
    look: { yaw: number; pitch: number; eyeYaw: number; eyePitch: number },
    blink: number,
    goals: { L: HandGoal | null; R: HandGoal | null },
  ) {
    const { g, p, t, q } = this,
      S = ['L', 'R'] as const;
    // pelvis and spine
    this.eul(pose[P.hipR], pose[P.hipR + 1], pose[P.hipR + 2], g.hips);
    const sitDrop = pose[P.hip + 1];
    p.hips.set(
      pose[P.hip] * this.scaleLeg,
      this.bind.hips.y + sitDrop * (this.bind.hips.y / REF_HIPS),
      pose[P.hip + 2] * this.scaleLeg,
    );
    g.root.identity();
    p.root.set(0, 0, 0);
    // feet first, so the pelvis can settle until both planted legs reach
    for (const s of S) {
      const o = s === 'L' ? P.lf : P.rf,
        ank = t[s === 'L' ? 0 : 1],
        fb = this.bind[`foot${s}`],
        tb = this.bind[`toe${s}`];
      const yaw = pose[o + 3],
        pitch = pose[o + 4];
      this.eul(0, yaw, 0, q[0]);
      this.eul(pitch, 0, 0, q[1]);
      g[`toe${s}`].copy(q[0]);
      g[`foot${s}`].copy(q[0]).multiply(q[1]);
      if (pitch > 34) g[`toe${s}`].multiply(this.eul((pitch - 34) * 0.9, 0, 0, q[2]));
      if (pitch < 0) {
        g[`toe${s}`].copy(g[`foot${s}`]);
        ank.set(0, fb.y, 0).applyQuaternion(g[`foot${s}`]);
      } else
        ank
          .subVectors(fb, tb)
          .applyQuaternion(g[`foot${s}`])
          .add(t[2].set(0, tb.y, tb.z - fb.z).applyQuaternion(q[0]));
      ank.x += pose[o] * (1 + (this.scaleLeg - 1) * 0.5);
      ank.y += pose[o + 1] * this.scaleLeg;
      ank.z += pose[o + 2] * this.scaleLeg;
    }
    for (let it = 0; it < 3; it++) {
      let need = 0;
      for (const s of S) {
        const ank = t[s === 'L' ? 0 : 1],
          planted = pose[(s === 'L' ? P.lf : P.rf) + 1] < 0.02;
        if (!planted) continue;
        const h = this.fk(`thigh${s}`),
          reach = (this.len[`thigh${s}`] + this.len[`shin${s}`]) * 0.997,
          dx = h.x - ank.x,
          dz = h.z - ank.z,
          flat = dx * dx + dz * dz,
          maxY = Math.sqrt(Math.max(0, reach * reach - flat)) + ank.y;
        need = Math.max(need, h.y - maxY);
      }
      if (need <= 1e-4) break;
      p.hips.y -= need;
    }
    this.eul(pose[P.sp] * 0.42, pose[P.sp + 1] * 0.38, pose[P.sp + 2] * 0.42, q[0]);
    this.fk('spine');
    g.spine.copy(g.hips).multiply(q[0]);
    this.eul(pose[P.sp] * 0.58, pose[P.sp + 1] * 0.62, pose[P.sp + 2] * 0.58, q[0]);
    this.fk('chest');
    g.chest.copy(g.spine).multiply(q[0]);
    const hy = pose[P.hd + 1] + look.yaw / D,
      hp = pose[P.hd] + look.pitch / D,
      hr = pose[P.hd + 2];
    this.eul(hp * 0.35, hy * 0.38, hr * 0.35, q[0]);
    this.fk('neck');
    g.neck.copy(g.chest).multiply(q[0]);
    this.eul(hp * 0.65, hy * 0.62, hr * 0.65, q[0]);
    this.fk('head');
    g.head.copy(g.neck).multiply(q[0]);
    for (const s of S) {
      this.fk(`eye${s}`);
      g[`eye${s}`].copy(g.head).multiply(this.eul(look.eyePitch / D, look.eyeYaw / D, 0, q[0]));
      this.fk(`lid${s}`);
      g[`lid${s}`].copy(g.head).multiply(this.eul((blink * 0.95 + Math.max(-0.12, look.eyePitch * 0.45)) / D, 0, 0, q[0]));
    }
    // legs
    for (const s of S) {
      const ank = t[s === 'L' ? 0 : 1],
        sg = s === 'L' ? 1 : -1,
        h = this.fk(`thigh${s}`),
        footYaw = pose[(s === 'L' ? P.lf : P.rf) + 3],
        out = pose[s === 'L' ? P.lk : P.rk];
      const pole = t[3].set(0, 0, 1).applyQuaternion(g.hips);
      pole.y *= 0.3;
      const a = Math.atan2(pole.x, pole.z) * 0.5 + (Math.abs(footYaw) > 60 ? sg * out : footYaw * 0.5 + sg * out) * D;
      pole.set(Math.sin(a), 0.12, Math.cos(a));
      this.twoBone(h, ank, this.len[`thigh${s}`], this.len[`shin${s}`], pole, p[`shin${s}`], t[4], t[5]);
      g[`thigh${s}`].multiplyQuaternions(basisQ(t[4], pole, q[3]), this.thighBind[s]);
      g[`shin${s}`].multiplyQuaternions(basisQ(t[5], pole, q[3]), this.shinBind[s]);
      p[`foot${s}`].copy(p[`shin${s}`]).addScaledVector(t[5], this.len[`shin${s}`]);
      this.fk(`toe${s}`);
    }
    // arms
    for (const s of S) {
      const sg = s === 'L' ? 1 : -1,
        hi = s === 'L' ? P.lh : P.rh,
        goal = goals[s],
        tgt = this.map(pose[hi], pose[hi + 1], pose[hi + 2], t[6]);
      if (goal?.pos && goal.weight > 0) tgt.lerp(goal.pos, goal.weight);
      this.fk(`clavicle${s}`);
      const reachUp = Math.max(0, tgt.y - p[`clavicle${s}`].y) * 42 + pose[s === 'L' ? P.lcl : P.rcl],
        fwd = (tgt.z - p[`clavicle${s}`].z) * 16;
      g[`clavicle${s}`]
        .copy(g.chest)
        .multiply(this.eul(0, -sg * Math.max(-12, Math.min(16, fwd)), sg * Math.min(26, reachUp), q[0]));
      const sh = this.fk(`upperArm${s}`),
        pi = s === 'L' ? P.le : P.re,
        pole = t[3].set(pose[pi], pose[pi + 1], pose[pi + 2]);
      pole.applyQuaternion(q[4].identity().slerp(g.chest, 0.6)).normalize();
      this.twoBone(sh, tgt, this.len[`upperArm${s}`], this.len[`foreArm${s}`], pole, p[`foreArm${s}`], t[4], t[5]);
      g[`upperArm${s}`].multiplyQuaternions(basisQ(t[4], pole, q[3]), this.armBind[s]);
      g[`foreArm${s}`].multiplyQuaternions(basisQ(t[5], pole, q[3]), this.foreBind[s]);
      this.fk(`hand${s}`);
      // wrist: authored finger/palm directions, with half of the twist borrowed by the forearm
      const wi = s === 'L' ? P.lw : P.rw,
        fi = s === 'L' ? P.lhf : P.rhf,
        hand = g[`hand${s}`].copy(g[`foreArm${s}`]);
      let w = pose[wi];
      const aim = (f: THREE.Vector3, pl: THREE.Vector3, k: number) => {
        basisQ(f, pl, q[3]).multiply(this.handBind[s]);
        hand.slerp(q[3], k);
      };
      if (w > 0.001)
        aim(t[7].set(pose[fi], pose[fi + 1], pose[fi + 2]).normalize(), t[8].set(pose[fi + 3], pose[fi + 4], pose[fi + 5]), w);
      if (goal?.fingers && goal.palm) {
        const k = goal.weight * (goal.aimWeight ?? 1);
        aim(t[7].copy(goal.fingers).normalize(), t[8].copy(goal.palm), k);
        w = Math.max(w, k);
      }
      if (w > 0.001) {
        const rel = q[4].copy(hand).multiply(q[5].copy(g[`foreArm${s}`]).invert()),
          ax = t[5],
          tw = 2 * Math.atan2(rel.x * ax.x + rel.y * ax.y + rel.z * ax.z, rel.w),
          a = Math.atan2(Math.sin(tw), Math.cos(tw)) * 0.5;
        g[`foreArm${s}`].premultiply(q[6].setFromAxisAngle(ax, a));
      }
      const curl = pose[s === 'L' ? P.lc : P.rc],
        spread = pose[s === 'L' ? P.ls : P.rs],
        axis = this.fingerAxis[s],
        pa = this.palmAxis[s];
      (['thumb', 'index', 'middle', 'ring', 'pinky'] as const).forEach((f, i) => {
        const c = this.curl[s]?.[i] ?? curl * (i === 0 ? 0.55 : 1 + (i - 2) * 0.05),
          sp = (i === 0 ? 0.35 : (2 - i) * 0.13 + 0.03) * spread * (s === 'L' ? -1 : 1);
        g[`${f}1${s}`]
          .copy(hand)
          .multiply(q[3].setFromAxisAngle(pa, sp))
          .multiply(q[5].setFromAxisAngle(axis, c * (i === 0 ? 0.75 : 1.35)));
        g[`${f}2${s}`].copy(g[`${f}1${s}`]).multiply(q[5].setFromAxisAngle(axis, c * (i === 0 ? 0.9 : 1.6)));
      });
    }
    for (const n of ['hair1', 'hair2', 'hair3']) {
      this.fk(n);
      g[n].copy(g.head);
    }
    for (const n of ['sash1', 'sash2', 'sash3']) {
      this.fk(n);
      g[n].copy(g.hips);
    }
  }
  private twoBone(
    a: THREE.Vector3,
    c: THREE.Vector3,
    l1: number,
    l2: number,
    pole: THREE.Vector3,
    mid: THREE.Vector3,
    d1: THREE.Vector3,
    d2: THREE.Vector3,
  ) {
    const d = d2.subVectors(c, a);
    let L = d.length();
    if (L < 1e-5) {
      d.set(0, -1, 0);
      L = 1e-5;
    } else d.divideScalar(L);
    L = Math.max(Math.abs(l1 - l2) + 0.02, Math.min(L, (l1 + l2) * 0.999));
    const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L),
      y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const n = d1.copy(pole).addScaledVector(d, -pole.dot(d));
    if (n.lengthSq() < 1e-6) n.set(0, 0, -1).addScaledVector(d, d.z);
    n.normalize();
    mid.copy(a).addScaledVector(d, x).addScaledVector(n, y);
    const end = this.t[9].copy(a).addScaledVector(d, L);
    d1.subVectors(mid, a).normalize();
    d2.subVectors(end, mid).normalize();
  }
  /** Write local transforms. Call after solve() and any spring passes. */
  apply() {
    const q = this.q[7];
    for (const n of this.order) {
      const pn = this.parent[n],
        b = this.bones[n];
      if (!pn) {
        b.quaternion.identity();
        continue;
      }
      b.quaternion.copy(q.copy(this.g[pn]).invert().multiply(this.g[n]));
      if (n === 'hips') b.position.copy(this.p.hips);
    }
  }
  /** Character-space palm centre. */
  palm(s: 'L' | 'R', out: THREE.Vector3, along = 0.075, off = 0.035) {
    const f = this.bind[`hand${s}`];
    return out
      .copy(f)
      .sub(this.bind[`foreArm${s}`])
      .normalize()
      .multiplyScalar(along)
      .addScaledVector(this.palmAxis[s], off)
      .applyQuaternion(this.g[`hand${s}`])
      .add(this.p[`hand${s}`]);
  }
}
const mk2 = (f: (s: 'L' | 'R') => THREE.Vector3) => ({ L: f('L'), R: f('R') });
