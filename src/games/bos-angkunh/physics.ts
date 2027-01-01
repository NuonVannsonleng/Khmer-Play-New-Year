import { cos, hypot, sin } from '../core/dmath';
import type RapierNS from '@dimforge/rapier3d-compat';
import { RULES as R } from './rules';

type Rapier = typeof RapierNS;
let lib: Promise<Rapier> | null = null;
/** The solver is about 2 MB, so it only loads when this game opens. */
export const loadRapier = () =>
  (lib ??= import('@dimforge/rapier3d-compat')
    .then(async (m) => {
      const r = (m.default ?? m) as Rapier;
      const warn = console.warn;
      console.warn = () => {};
      try {
        await r.init();
      } finally {
        console.warn = warn;
      }
      warmUp(r);
      return r;
    })
    .catch((e) => {
      lib = null;
      throw e;
    }));
/** One unseen flick while the loading card is up. The engine compiles its slow paths here, not during the first real shot. */
function warmUp(r: Rapier) {
  for (let n = 0; n < 2; n++) {
    const w = new SeedWorld(r);
    w.plant(
      0,
      [-0.34, 0, 0.34].map((x) => ({ x, z: R.rowZ })),
    );
    w.flick(0, 0, 6);
    for (let i = 0; i < 80; i++) w.step();
    w.dispose();
  }
}
export interface SeedState {
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}
export interface Target {
  body: RapierNS.RigidBody;
  home: { x: number; z: number };
  down: boolean;
  lane: number;
  index: number;
}

/** Rigid seeds on packed earth. Flat round bodies: a cylinder whose axis is local Y. */
export class SeedWorld {
  readonly world: RapierNS.World;
  targets: Target[] = [];
  shots: RapierNS.RigidBody[] = [];
  private events: RapierNS.EventQueue;
  private ids = new Map<number, string>();
  constructor(private r: Rapier) {
    this.world = new r.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / 120;
    this.events = new r.EventQueue(true);
    const g = this.world.createRigidBody(r.RigidBodyDesc.fixed());
    const c = this.world.createCollider(
      r.ColliderDesc.cuboid(8, 0.5, 8).setTranslation(0, -0.5, 0).setFriction(0.75).setRestitution(0.32),
      g,
    );
    this.ids.set(c.handle, 'ground');
  }
  private seed(x: number, y: number, z: number, upright: boolean) {
    const r = this.r,
      d = r.RigidBodyDesc.dynamic().setTranslation(x, y, z).setCcdEnabled(true).setLinearDamping(0.12).setAngularDamping(0.5);
    if (upright) d.setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 });
    const b = this.world.createRigidBody(d);
    const c = this.world.createCollider(
      r.ColliderDesc.roundCylinder(R.thick / 2 - 0.008, R.radius - 0.008, 0.008)
        .setDensity(900)
        .setFriction(0.55)
        .setRestitution(0.38)
        .setActiveEvents(r.ActiveEvents.COLLISION_EVENTS),
      b,
    );
    return { b, c };
  }
  plant(lane: number, spots: { x: number; z: number }[]) {
    spots.forEach((p, i) => {
      const { b, c } = this.seed(p.x, R.radius, p.z, true);
      this.ids.set(c.handle, `t${lane}-${i}`); // a shallow foot stands in for the pressed earth that holds the seed on edge
      this.world.createCollider(
        this.r.ColliderDesc.cuboid(0.042, 0.021, 0.007)
          .setTranslation(0, 0, R.radius - 0.007)
          .setDensity(1500)
          .setFriction(0.9),
        b,
      );
      b.sleep();
      this.targets.push({ body: b, home: { ...p }, down: false, lane, index: i });
    });
  }
  flick(x: number, yaw: number, speed: number) {
    const { b, c } = this.seed(x, R.height, R.throwZ - 0.5, false);
    this.ids.set(c.handle, 'shot');
    const v = speed * cos(R.pitch);
    b.setLinvel({ x: sin(yaw) * v, y: speed * sin(R.pitch) * 0.55, z: -cos(yaw) * v }, true);
    b.setAngvel({ x: 0, y: 16, z: 0 }, true);
    this.shots.push(b);
    return b;
  }
  /** One 60 Hz tick is two solver substeps. Returns contacts as [kind a, kind b]. */
  step(): [string, string][] {
    const out: [string, string][] = [];
    for (let i = 0; i < 2; i++) {
      this.world.step(this.events);
      this.events.drainCollisionEvents((a, b, on) => {
        if (on) out.push([this.ids.get(a) ?? '', this.ids.get(b) ?? '']);
      });
    }
    return out;
  }
  /** Fallen when it leans past the limit or has left its marked spot. */
  fallen(t: Target) {
    const q = t.body.rotation(),
      p = t.body.translation();
    const up = Math.abs(2 * (q.y * q.z - q.w * q.x));
    const axisY = Math.abs(1 - 2 * (q.x * q.x + q.z * q.z));
    void up;
    return axisY > sin(R.tipAngle) || hypot(p.x - t.home.x, p.z - t.home.z) > R.leave;
  }
  quiet() {
    return [...this.targets.map((t) => t.body), ...this.shots].every((b) => {
      if (b.isSleeping()) return true;
      const v = b.linvel(),
        w = b.angvel();
      return hypot(v.x, v.y, v.z) < 0.06 && hypot(w.x, w.y, w.z) < 0.5;
    });
  }
  clear() {
    for (const t of this.targets) this.world.removeRigidBody(t.body);
    this.clearShots();
    this.targets = [];
    this.ids.forEach((v, k) => {
      if (v !== 'ground') this.ids.delete(k);
    });
  }
  clearShots() {
    for (const b of this.shots) this.world.removeRigidBody(b);
    this.shots = [];
  }
  static read(b: RapierNS.RigidBody, o: SeedState) {
    const p = b.translation(),
      q = b.rotation();
    o.x = p.x;
    o.y = p.y;
    o.z = p.z;
    o.qx = q.x;
    o.qy = q.y;
    o.qz = q.z;
    o.qw = q.w;
    return o;
  }
  dispose() {
    this.events.free();
    this.world.free();
  }
}
