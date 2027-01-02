import * as THREE from 'three';
import { audio } from '@/audio/engine';
import type { AvatarId, GameModeId } from '@/games/core/types';
import { HOSTS } from '@/games/hosts';
import { modeKey, translate, type Locale } from '@/i18n';
import { control } from '@/village/control';
import { indoors, upstairs } from '@/village/house';
import { MAP_FLOORS, MAP_SOLIDS } from '@/village/map';
import { TABLE } from '@/village/romvong';
import { arrival, FAR, nearest, SPAWN, type Spot, SPOT_LIST, SPOTS } from '@/village/spots';
import { clearDistance, groundAt, SOLIDS, type Solid, WALK, Walker } from '@/village/walk';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Actor } from './actor';
import type { ClipName } from './clips';
import { branch, bucket, clayPot, sack, stool } from './festkit';
import { Home } from './home';
import { Chhoung, groundRing, redWeave, Rope, seat, seedGeometry, shellGeo } from './props';
import { TIERS } from './lod';
import { type CastId, damp, disposeTree, EVERYONE, v3 } from './view';
import type { Wear } from '@/shop/goods';
import { useShop } from '@/store/shop';
import { ShopStall } from './stall';
import { dressUp, sample, Trails } from './wear';
import { Romvong } from './romvong';
import { Waypoint } from './waypoint';
import type { World } from './world';
import { useHome } from '@/store/home';
import { asset } from '@/url';

/** Nobody stands in two places you could see at once. */
function hostOf(m: GameModeId, avatar: CastId): CastId {
  if (HOSTS[m] !== avatar) return HOSTS[m];
  const s = SPOTS[m],
    close = SPOT_LIST.filter((o) => o !== s && Math.hypot(o.x - s.x, o.z - s.z) < 65).map((o) => HOSTS[o.mode]);
  return EVERYONE.find((e) => e !== avatar && !close.includes(e)) ?? EVERYONE.find((e) => e !== avatar)!;
}
const DOING: Record<GameModeId, ClipName> = {
  'chol-chhoung': 'idleDara',
  'bos-angkunh': 'crouchAim',
  'teanh-proat': 'brace',
  'leak-kanseng': 'sit',
  'chab-kon-khlaeng': 'henGuard',
  'sdaech-chong': 'king',
  'kouh-traloak': 'clapLoop',
  'lort-antaek': 'ready',
  'kham-pekuok': 'idle',
  'ram-kaoey': 'clapLoop',
  'boum-teuk': 'idle',
  pongrat: 'idle',
  'lout-bav': 'ready',
  'dandeum-sloek': 'idle',
  'veay-kaom': 'ready',
};
const STANDS = (m: GameModeId) => !['leak-kanseng', 'sdaech-chong', 'bos-angkunh', 'teanh-proat'].includes(m);
interface Place {
  spot: Spot;
  who: CastId;
  actor: Actor;
  sign: THREE.Group;
  board: THREE.Mesh;
  tex: THREE.CanvasTexture;
  ring: THREE.Mesh;
  home: number;
  greet: number;
  step: ((dt: number, t: number) => void) | null;
  /** time saved up while this friend is far away and moves in bigger steps */ owed: number;
}
export interface VillageHooks {
  make(id: CastId, k: 'me' | 'far'): Promise<Actor>;
  closer(id: CastId): Promise<GLTF>;
  near(m: GameModeId | null): void;
  reduced(): boolean;
  moved(): void;
  shop(): void;
}
/** someone walking here from another phone */
interface Folk {
  name: string;
  avatar: AvatarId;
  wear: Wear;
  on: boolean;
  actor: Actor | null;
  sprite: THREE.Sprite;
  tag(name: string): void;
  at: THREE.Vector3 | null;
  to: [number, number, number, number, number] | null;
  air: boolean;
}
function nameTag(name: string) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false }));
  sprite.renderOrder = 20;
  let now = name;
  const draw = () => {
    const x = c.getContext('2d')!;
    let size = 62;
    do x.font = `700 ${size}px "Outfit Variable", "Kantumruy Pro", sans-serif`;
    while (x.measureText(now).width > 430 && (size -= 3) > 24);
    const w = Math.min(500, x.measureText(now).width + 64);
    x.clearRect(0, 0, 512, 128);
    x.fillStyle = '#1f3a5f';
    x.beginPath();
    x.roundRect(256 - w / 2, 12, w, 104, 34);
    x.fill();
    x.fillStyle = '#fff';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(now, 256, 67);
    tex.needsUpdate = true;
  };
  const write = (n: string) => {
    now = n;
    draw();
    void Promise.all([
      document.fonts.load('700 40px "Outfit Variable"', 'Name'),
      document.fonts.load('700 40px "Kantumruy Pro"', 'ឈ្មោះ'),
    ])
      .then(draw)
      .catch(() => {});
  };
  write(name);
  return { sprite, write };
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The village you walk around in between games. Every game has its own place, with a friend who looks after it. */
export class Village {
  readonly root = new THREE.Group();
  readonly walker = new Walker();
  player!: Actor;
  avatar: AvatarId = 'dara';
  near: GameModeId | null = null;
  /** the game someone asked to be taken to */ heading: GameModeId | null = null;
  readonly cam = { at: v3(0, 1.3, 9), yaw: 0, pitch: 0.26, tilt: 0.26, dist: 5.4, want: 5.4, free: 9 };
  readonly home: Home;
  readonly romvong: Romvong;
  /** the opening menu is up; where you stood before it */ private titled: { x: number; z: number; yaw: number } | null = null;
  /** the map point that leads to a game */ readonly point = new Waypoint();
  /** the shop is open: you turn to the camera and stand still */ private fitting = false;
  private clothes: Wear = [];
  private readonly trails = new Trails();
  private readonly stall = new ShopStall();
  private blocks: Solid[] = [];
  private places: Place[] = [];
  private arrow: THREE.Mesh;
  private target: THREE.Mesh;
  private images = new Map<GameModeId, HTMLImageElement>();
  private label: { locale: Locale; done: GameModeId[] } = { locale: 'en', done: [] };
  private strode = 0;
  private walked = 0;
  private t = 0;
  private airborne = false;
  private token = 0;
  /** people from other phones */ private folk = new Map<number, Folk>();
  private ray = new THREE.Raycaster();
  constructor(
    private world: World,
    private hooks: VillageHooks,
  ) {
    this.walker.place(SPAWN.x, SPAWN.z, SPAWN.yaw);
    this.home = new Home(world, () => this.solidify());
    this.romvong = new Romvong((id) => this.hooks.make(id, 'far'));
    this.root.add(this.home.root, this.romvong.root, this.trails.root, this.stall.root);
    this.arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.2, 0.36, 4).rotateX(Math.PI),
      new THREE.MeshBasicMaterial({ color: '#c83e37', toneMapped: false }),
    );
    this.target = groundRing(0.16, 0.24, '#fff3dc', 0.9);
    this.arrow.visible = this.target.visible = false;
    this.root.add(this.arrow, this.target, this.point.root);
  }
  async build(avatar: AvatarId) {
    await this.world.village();
    this.home.build();
    this.romvong.build(this.world.tier !== 'high');
    await Promise.all([this.cast(avatar), ...SPOT_LIST.map((s) => this.image(s.mode))]);
    this.relabel(this.label.locale, this.label.done);
  }
  private solidify() {
    this.blocks = [...SOLIDS, ...MAP_SOLIDS, ...this.solids(), ...this.home.solids()];
    this.walker.setSolids(this.blocks, MAP_FLOORS);
  }
  private image(m: GameModeId) {
    return new Promise<void>((ok) => {
      const i = new Image();
      i.onload = i.onerror = () => ok();
      i.src = asset(`/thumbs/${m}.webp`);
      this.images.set(m, i);
    });
  }
  /** Put the chosen friend under your control. The others walk in as their models arrive, so you can move at once. */
  async cast(avatar: AvatarId) {
    const t = ++this.token,
      me = await this.hooks.make(avatar, 'me');
    if (t !== this.token) return me.dispose();
    if (this.romvong.on) this.romvong.leave(this.player);
    this.player?.dispose();
    this.home.forget();
    this.player = me;
    this.avatar = avatar;
    me.mood = 'grin';
    dressUp(me, this.clothes);
    this.root.add(me.group);
    me.teleport(this.walker.x, this.walker.z, this.walker.yaw).idle(0);
    this.settled = this.hosts(avatar, t).catch((e) => console.error(e));
  }
  /** for tools/goodshots.ts */ readonly sample = sample;
  /** What you have on. */
  wear(w: Wear) {
    this.clothes = w;
    if (this.player) dressUp(this.player, w);
  }
  /** Stand still and turn to the camera, to look at yourself in the shop. */
  fit(on: boolean) {
    this.fitting = on;
    if (!on) return;
    if (this.home.seat) this.home.stand(this.walker);
    this.home.arrange(false);
    if (this.player) this.dance(false);
    this.walker.goal = null;
    this.heading = null;
  }
  /** resolves once every friend is at their game */ settled: Promise<void> = Promise.resolve();
  private async hosts(avatar: AvatarId, t: number) {
    const who = (m: GameModeId) => hostOf(m, avatar);
    await Promise.all([
      this.romvong.cast(avatar, who('chol-chhoung')),
      this.stall.open(avatar, (id) => this.hooks.make(id, 'far')),
      ...SPOT_LIST.map(async (s) => {
        const old = this.places.find((p) => p.spot.mode === s.mode);
        if (old?.who === who(s.mode)) return;
        const a = await this.hooks.make(who(s.mode), 'far');
        if (t !== this.token) return a.dispose();
        if (old) this.drop(old);
        this.places = this.places.filter((p) => p !== old);
        this.places.push(this.place(s, who(s.mode), a));
        this.relabel(this.label.locale, this.label.done);
      }),
    ]);
  }
  /** Show exactly these people. Models arrive one by one. */
  people(list: { id: number; name: string; avatar: AvatarId; wear: Wear; on: boolean }[]) {
    for (const [id, f] of this.folk) {
      const m = list.find((x) => x.id === id);
      if (!m || m.avatar !== f.avatar) this.part(id);
    }
    for (const m of list) {
      const f = this.folk.get(m.id);
      if (f) {
        f.on = m.on;
        f.wear = m.wear;
        if (f.actor) dressUp(f.actor, m.wear);
        if (f.name !== m.name) f.tag(m.name);
        continue;
      }
      const x = nameTag(m.name),
        n: Folk = { ...m, actor: null, sprite: x.sprite, tag: () => {}, at: null, to: null, air: false };
      n.tag = (name) => {
        n.name = name;
        x.write(name);
      };
      this.folk.set(m.id, n);
      void this.hooks
        .make(m.avatar, 'far')
        .then((a) => {
          if (this.folk.get(m.id) !== n) return a.dispose();
          n.actor = a;
          a.mood = 'grin';
          dressUp(a, n.wear);
          a.show('none');
          n.sprite.visible = false;
          a.idle(0);
          this.root.add(a.group, n.sprite);
        })
        .catch((e) => console.error(e));
    }
  }
  private part(id: number) {
    const f = this.folk.get(id);
    if (!f) return;
    this.folk.delete(id);
    this.trails.forget(f);
    f.actor?.dispose();
    f.sprite.removeFromParent();
    f.sprite.material.map?.dispose();
    f.sprite.material.dispose();
  }
  /** Where the others are now: x, y, z, direction, speed. */
  move(list: [number, [number, number, number, number, number]][]) {
    for (const [id, p] of list) {
      const f = this.folk.get(id);
      if (f) f.to = p;
    }
  }
  private friends(dt: number, me: THREE.Vector3) {
    const k = damp(9, dt);
    for (const f of this.folk.values()) {
      const a = f.actor,
        to = f.to;
      if (!a || !to) continue;
      const [x, y, z, yaw, sp] = to;
      if (sp < 0) {
        this.romvong.other(a, Math.round(-sp) - 1);
        f.at = a.pos.clone();
        f.sprite.visible = true;
        f.air = false;
        this.finish(f, a, dt, me);
        continue;
      }
      a.modify = null;
      if (!f.at || Math.hypot(f.at.x - x, f.at.z - z) > 4) {
        f.at = v3(x, y, z);
        a.teleport(x, z, yaw, y);
        f.sprite.visible = true;
      }
      const was = Math.hypot(x - f.at.x, z - f.at.z);
      f.at.lerp(v3(x, y, z), k);
      a.pos.copy(f.at);
      a.turnTo(yaw, dt, 11);
      const air = y > groundAt(MAP_FLOORS, x, z, y + 0.1) + 0.12;
      if (air !== f.air) {
        f.air = air;
        if (air) a.play('jumpAir', { fade: 0.1, restart: true });
        else a.play('land', { fade: 0.06, restart: true });
      } else if (!air) {
        if (sp > 0.25 || was > 0.12) a.walk(0.14);
        else if (['walk', 'king', 'sitChat'].includes(a.current) || (a.current === 'land' && a.time > 0.45)) a.idle(0.22);
      }
      this.finish(f, a, dt, me);
    }
  }
  private finish(f: Folk, a: Actor, dt: number, me: THREE.Vector3) {
    const c = this.cam;
    if (f.at) {
      a.lookAt = f.at.distanceTo(me) < 4 ? me.clone() : null;
      this.dress(a, f.avatar, f.at.x, f.at.y, f.at.z);
      a.update(dt);
      this.trails.follow(f, f.wear, f.at, a.current === 'walk', dt);
      // the name stays readable from across the yard
      const d = Math.hypot(
          f.at.x - c.at.x - Math.sin(c.yaw) * c.dist * Math.cos(c.pitch),
          f.at.z - c.at.z - Math.cos(c.yaw) * c.dist * Math.cos(c.pitch),
        ),
        s = Math.max(0.34, Math.min(1.1, d * 0.052));
      f.sprite.scale.set(s * 4, s, 1);
      f.sprite.position.set(f.at.x, f.at.y + 1.72 + s * 0.45, f.at.z);
      f.sprite.material.opacity = f.on ? 1 : 0.45;
    }
  }
  /** People close by get their detailed body, fetched the first time someone walks up to them. */
  private dress(a: Actor, id: CastId, x: number, y: number, z: number) {
    const e = this.world.eye,
      d = e.from(x, z),
      near = TIERS[this.world.tier].person;
    if (d < near + 4 && !a.hasClose && !this.asked.has(a)) {
      this.asked.add(a);
      void this.hooks
        .closer(id)
        .then((g) => a.attach(g, false))
        .catch(() => this.asked.delete(a));
    }
    const k = d > 8 && !e.sees(x, y + 0.9, z, 1.3) ? 'none' : d < near ? 'close' : 'far';
    a.show(k);
    for (const m of a.worn.values()) m.visible = d < 32;
    return k;
  }
  private asked = new WeakSet<Actor>();
  private solids(): Solid[] {
    return SPOT_LIST.flatMap((s) => [
      { x: s.host[0], z: s.host[1], r: s.mode === 'sdaech-chong' ? 0.42 : 0.3 },
      { x: s.sign[0], z: s.sign[1], r: 0.1 },
    ]);
  }
  private place(spot: Spot, who: CastId, actor: Actor): Place {
    const m = spot.mode,
      [hx, hz] = spot.host,
      // everyone looks past the circle toward the open yard, so you meet faces and not backs
      home = m === 'teanh-proat' ? -Math.PI / 2 : Math.atan2(spot.x - 0.3 - hx, spot.z + 2.2 - hz);
    actor.teleport(hx, hz, home, m === 'sdaech-chong' ? 0.06 : 0).play(DOING[m], { fade: 0 });
    actor.mood = 'grin';
    this.root.add(actor.group);
    const sign = new THREE.Group(),
      wood = new THREE.MeshStandardMaterial({ color: '#7a4a2a', roughness: 0.85 }),
      post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.7, 8), wood),
      back = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 0.05), wood),
      canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 540;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(1.22, 1.03),
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.9,
        emissive: '#ffffff',
        emissiveMap: tex,
        emissiveIntensity: 0.28,
      }),
    );
    post.position.y = 0.85;
    back.position.y = 2.15;
    board.position.set(0, 2.15, 0.028);
    post.castShadow = back.castShadow = true;
    board.userData.mode = back.userData.mode = m;
    sign.add(post, back, board);
    sign.position.set(spot.sign[0], 0, spot.sign[1]);
    this.root.add(sign);
    const ring = groundRing(1.28, 1.36, '#fff3dc', 0.55, 64);
    ring.position.set(spot.x, 0.014, spot.z);
    this.root.add(ring);
    const p: Place = { spot, who, actor, sign, board, tex, ring, home, greet: -9, step: null, owed: 0 };
    p.step = this.props(p);
    return p;
  }
  /** A small prop says what the game is before you read the sign. */
  private props(p: Place): Place['step'] {
    const a = p.actor,
      g = new THREE.Group(),
      m = p.spot.mode,
      hand = v3(),
      [hx, hz] = p.spot.host,
      put = (o: THREE.Object3D, x: number, y: number, z: number) => {
        o.position.set(x, y, z).applyAxisAngle(v3(0, 1, 0), p.home);
        o.position.x += hx;
        o.position.z += hz;
        o.traverse((c) => {
          c.castShadow = c.receiveShadow = true;
        });
        g.add(o);
        return o;
      };
    this.root.add(g);
    p.actor.group.userData.props = g;
    if (m === 'chol-chhoung') {
      const c = new Chhoung();
      g.add(c.group);
      const y = { v: 0, vy: 0 };
      return (dt, t) => {
        a.hand('R', hand, 0.08, 0.07);
        // a lazy little toss, caught in the same palm
        const u = (t % 2.4) / 0.72;
        y.v = u < 1 ? 1.3 * u * (1 - u) * 1.3 : 0;
        hand.y += y.v;
        c.vel.set(0, u < 1 ? 3 * (1 - 2 * u) : 0, 0);
        c.pos.copy(hand);
        c.update(dt, this.world.wind);
      };
    }
    if (m === 'bos-angkunh') {
      const geo = seedGeometry(0.1, 0.036),
        mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, clearcoat: 0.5 });
      for (let i = -2; i <= 2; i++) {
        const s = new THREE.Mesh(geo, mat);
        put(s, i * 0.3, 0.095, 1.25);
        s.rotation.set(Math.PI / 2, 0, p.home, 'YXZ');
        s.rotation.y = p.home;
      }
      return null;
    }
    if (m === 'teanh-proat') {
      const r = new Rope(40, 0.022),
        stake = put(
          new THREE.Mesh(
            new THREE.CylinderGeometry(0.06, 0.07, 0.95, 8),
            new THREE.MeshStandardMaterial({ color: '#7a4a2a', roughness: 0.9 }),
          ),
          0,
          0.47,
          2.0,
        ),
        L = v3(),
        R = v3(),
        end = v3(stake.position.x, 0.72, stake.position.z);
      g.add(r.mesh);
      return () => {
        a.hand('L', L, 0.06, 0.02);
        a.hand('R', R, 0.06, 0.02);
        r.set((u, o) => {
          if (u < 0.12) o.lerpVectors(R, L, u / 0.12).add(hand.set(0, u < 0.02 ? -0.05 : 0, 0));
          else {
            const k = (u - 0.12) / 0.88;
            o.lerpVectors(L, end, k).y -= Math.sin(k * Math.PI) * 0.03;
          }
        });
      };
    }
    if (m === 'leak-kanseng') {
      const c = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.03, 0.26, 6, 1, 4),
        new THREE.MeshStandardMaterial({ map: redWeave(), roughness: 0.95 }),
      );
      put(c, 0.05, 0.02, -0.5);
      c.rotation.y = p.home + 0.35;
      return null;
    }
    if (m === 'sdaech-chong') {
      const s = seat();
      put(s, 0, 0, 0);
      s.rotation.y = p.home;
      return null;
    }
    if (m === 'kouh-traloak') {
      const geo = shellGeo(0.075),
        mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }),
        sh = [0, 1].map(() => {
          const s = new THREE.Mesh(geo, mat);
          s.castShadow = true;
          g.add(s);
          return s;
        }),
        f = v3(),
        up = v3(0, 1, 0);
      return () => {
        for (const i of [0, 1]) {
          const s = i ? 'R' : 'L';
          a.hand(s, hand, 0.07, 0.03);
          a.hand(s, f, 0.07, 0.13);
          f.sub(hand).normalize();
          sh[i].position.copy(hand).addScaledVector(f, -0.045);
          sh[i].quaternion.setFromUnitVectors(up, f.negate());
        }
      };
    }
    if (m === 'lort-antaek') {
      let last = -1;
      return (_, t) => {
        // hop on the spot every few seconds
        const u = (t + 1) % 3.2;
        const phase = u < 0.25 ? 1 : u < 0.9 ? 2 : u < 1.3 ? 3 : 0;
        if (phase !== last && this.t - p.greet > 2) {
          last = phase;
          a.play(phase === 1 ? 'jumpCrouch' : phase === 2 ? 'jumpAir' : phase === 3 ? 'land' : 'ready', {
            fade: 0.1,
            restart: true,
          });
        }
        const k = (u - 0.25) / 0.65;
        a.pos.y = k > 0 && k < 1 ? 4 * 0.5 * k * (1 - k) : 0;
      };
    }
    if (m === 'ram-kaoey') {
      ['#c8352f', '#2f6fb3', '#2f8a57'].forEach((c, i) => put(stool(c), (i - 1) * 0.62, 0, 1.0 + (i % 2) * 0.28));
      return null;
    }
    if (m === 'boum-teuk') {
      put(bucket(), -0.15, 0, 0.72);
      return null;
    }
    if (m === 'veay-kaom') {
      for (const [x, z] of [
        [-0.5, 0.75],
        [0.05, 0.95],
      ])
        put(clayPot(), x, 0.37, z);
      return null;
    }
    if (m === 'lout-bav') {
      const k = put(sack(), 0.55, 0, 0.45);
      k.scale.y = 0.62;
      return null;
    }
    if (m === 'dandeum-sloek' || m === 'kham-pekuok') {
      const o =
        m === 'kham-pekuok'
          ? new THREE.Mesh(
              new THREE.SphereGeometry(0.1, 24, 16).scale(1, 0.82, 1),
              new THREE.MeshStandardMaterial({ color: '#b98a50', roughness: 0.75 }),
            )
          : branch();
      o.traverse((c) => (c.castShadow = true));
      g.add(o);
      const goal = { pos: v3(-0.2, 1.08, 0.32), weight: 1 };
      a.goals.R = goal;
      return (_, t) => {
        a.goals.R = a.current === 'wave' ? null : goal;
        a.hand('R', o.position, 0.07, m === 'kham-pekuok' ? 0.09 : 0.03);
        if (m === 'dandeum-sloek') o.rotation.set(0.35, a.yaw, Math.sin(t * 2) * 0.12);
      };
    }
    return null;
  }
  private drop(p: Place) {
    const g = p.actor.group.userData.props as THREE.Group | undefined;
    p.actor.dispose();
    if (g) disposeTree(g);
    p.tex.dispose();
    disposeTree(p.sign);
    disposeTree(p.ring);
  }
  relabel(locale: Locale, done: GameModeId[]) {
    this.label = { locale, done };
    const draw = () =>
      this.places.forEach((p) => {
        const c = p.tex.image as HTMLCanvasElement,
          x = c.getContext('2d')!,
          W = c.width,
          H = c.height,
          im = this.images.get(p.spot.mode),
          o: Locale = locale === 'en' ? 'km' : 'en',
          k = modeKey(p.spot.mode, 'name');
        x.fillStyle = '#faf6f0';
        x.fillRect(0, 0, W, H);
        if (im?.naturalWidth) x.drawImage(im, 0, 0, W, 360);
        x.fillStyle = '#c83e37';
        x.fillRect(0, 360, W, 8);
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        const fit = (txt: string, size: number, weight: number, y: number, color: string) => {
          let s = size;
          do {
            x.font = `${weight} ${s}px "Outfit Variable", "Kantumruy Pro", sans-serif`;
            s -= 2;
          } while (x.measureText(txt).width > W - 40 && s > 20);
          x.fillStyle = color;
          x.fillText(txt, W / 2, y);
        };
        fit(translate(locale, k), locale === 'en' ? 72 : 66, 700, 422, '#1a1817');
        fit(translate(o, k), 46, 500, 492, '#61584f');
        if (done.includes(p.spot.mode)) {
          x.fillStyle = '#2c6b46';
          x.beginPath();
          x.arc(W - 62, 62, 46, 0, 7);
          x.fill();
          x.strokeStyle = '#fff';
          x.lineWidth = 12;
          x.lineCap = x.lineJoin = 'round';
          x.beginPath();
          x.moveTo(W - 84, 62);
          x.lineTo(W - 68, 79);
          x.lineTo(W - 40, 46);
          x.stroke();
        }
        p.tex.needsUpdate = true;
      });
    draw();
    void Promise.all([
      document.fonts.load('700 40px "Outfit Variable"', 'Khmer'),
      document.fonts.load('700 40px "Kantumruy Pro"', 'ខ្មែរ'),
      document.fonts.load('500 40px "Kantumruy Pro"', 'ខ្មែរ'),
    ])
      .then(draw)
      .catch(() => {});
  }
  show(on: boolean) {
    this.root.visible = on;
    if (!on) {
      this.walker.goal = null;
      this.world.focusShadow(0, 0, 9.5);
      control.clear();
    }
  }
  /** Walk to a game by itself, for anyone who would rather pick from the list. */
  goTo(m: GameModeId) {
    const s = SPOTS[m];
    this.dance(false);
    if (this.home.seat) this.home.stand(this.walker);
    this.home.arrange(false);
    if (Math.hypot(this.walker.x - s.x, this.walker.z - s.z) > FAR || this.walker.y > 1) {
      const a = arrival(s);
      this.walker.place(a.x, a.z, Math.PI);
      this.look(a.x, a.z);
    }
    this.heading = m;
    this.walker.goal = { x: s.x, z: s.z + 0.5, near: 0.55 };
    this.cam.free = 9;
  }
  /** Put a map point on a game and show the way there. You walk it yourself. */
  guide(m: GameModeId | null) {
    if (m && this.home.seat) this.home.stand(this.walker);
    if (m) this.home.arrange(false);
    if (m) this.dance(false);
    this.point.set(m, m ? this.images.get(m) : undefined);
    this.walker.goal = null;
    this.heading = null;
    this.swing = m ? 1.1 : 0;
  }
  /** seconds left to turn the view towards the way */ private swing = 0;
  /** For the screen: how far it still is, and which way to turn, 0 being straight ahead. */
  bearing(): { left: number; turn: number } | null {
    const w = this.point.way;
    if (!w) return null;
    const [x, z] = w.ahead(6),
      dx = x - this.walker.x,
      dz = z - this.walker.z,
      s = Math.sin(this.cam.yaw),
      c = Math.cos(this.cam.yaw);
    return { left: w.left, turn: Math.atan2(dx * c - dz * s, -dx * s - dz * c) };
  }
  /** Stand right at a game, which is where you return after playing it. */
  standAt(m: GameModeId) {
    const s = SPOTS[m];
    this.walker.place(s.x, s.z + 1.15, Math.PI);
    this.look(s.x, s.z + 1.15);
    this.near = null;
  }
  /** put the camera straight behind someone who just arrived */
  private look(x: number, z: number) {
    this.cam.yaw = 0;
    this.cam.at.set(x, 1.3, z);
  }
  /** E, or the button that says what you can do here */
  act() {
    if (useHome.getState().shop) return this.hooks.shop();
    if (this.player) this.home.press(this.walker, this.player);
  }
  /** Behind the opening menu you dance with everyone, and the picture drifts slowly round the table. */
  title(on: boolean) {
    const w = this.walker;
    if (on === !!this.titled) return;
    if (on) {
      if (this.home.seat) this.home.stand(w);
      this.home.arrange(false);
      this.titled = w.y > 0.5 ? { ...SPAWN } : { x: w.x, z: w.z, yaw: w.yaw };
      return;
    }
    const { x, z, yaw } = this.titled!;
    this.titled = null;
    if (this.player) this.dance(false);
    w.place(x, z, yaw);
    this.cam.yaw = wrap(yaw + Math.PI);
    this.cam.at.set(x, 1.3, z);
    this.cam.free = 9;
  }
  /** Into the circle, or out of it again. */
  dance(on = !this.romvong.on) {
    if (!this.player || on === this.romvong.on) return;
    if (!on) return this.romvong.leave(this.player);
    const taken = new Set([...this.folk.values()].map((f) => (f.to && f.to[4] < 0 ? Math.round(-f.to[4]) - 1 : -1)));
    this.romvong.join(this.walker, this.player, (s) => taken.has(s));
  }
  tap(ndc: THREE.Vector2, camera: THREE.Camera) {
    this.ray.setFromCamera(ndc, camera);
    const hit = this.ray.intersectObjects(
      this.places.map((p) => p.sign),
      true,
    )[0];
    if (hit?.object.userData.mode) return this.goTo(hit.object.userData.mode as GameModeId);
    const o = this.ray.ray.origin,
      d = this.ray.ray.direction;
    if (d.y > -0.02) return;
    const k = (this.walker.y - o.y) / d.y,
      x = o.x + d.x * k,
      z = o.z + d.z * k;
    // a tap before the first picture is drawn has no place on the ground yet
    if (!(k >= 0 && k <= 26) || !Number.isFinite(x + z)) return;
    const s = SPOT_LIST.find((q) => Math.hypot(q.x - x, q.z - z) < 1.35 || Math.hypot(q.host[0] - x, q.host[1] - z) < 0.7);
    if (s) return this.goTo(s.mode);
    this.heading = null;
    this.walker.goal = { x, z, near: 0.18 };
  }
  update(dt: number, narrow: boolean) {
    const w = this.walker,
      c = this.cam,
      C = control,
      reduced = this.hooks.reduced();
    this.t += dt;
    if (this.titled && this.player && !this.romvong.on) {
      this.walker.place(TABLE.x, TABLE.z + 3, 0);
      this.dance(true);
    }
    // look
    if (C.look.x || C.look.y) c.free = 0;
    c.yaw = wrap(c.yaw - C.look.x);
    c.pitch = Math.max(0.06, Math.min(0.95, c.pitch + C.look.y));
    c.want = Math.max(2.6, Math.min(8.5, c.want * Math.exp(C.zoom)));
    C.look.x = C.look.y = C.zoom = 0;
    c.free += dt;
    // move
    const K = C.keys,
      sx = C.stick.x + (K.right ? 1 : 0) - (K.left ? 1 : 0),
      sy = C.stick.y + (K.down ? 1 : 0) - (K.up ? 1 : 0),
      cy = Math.cos(c.yaw),
      sn = Math.sin(c.yaw);
    const moving = Math.hypot(sx, sy) > 0.05;
    if (this.home.seat && (moving || C.jump || w.goal)) {
      this.home.stand(w);
      C.jump = false;
    }
    // the dance carries the view round with you
    if (this.romvong.on && !this.titled && !reduced) c.yaw = wrap(c.yaw + this.romvong.turned);
    // one step of your own and you are out of the dance
    if (this.romvong.on && (moving || C.jump || w.goal)) this.dance(false);
    if (C.jump) {
      if (!this.home.busy) w.jump();
      C.jump = false;
    }
    if (moving) this.heading = null;
    if (this.fitting) {
      const to = c.yaw + (useShop.getState().back ? Math.PI * 0.9 : -0.25);
      w.yaw = wrap(w.yaw + wrap(to - w.yaw) * damp(reduced ? 60 : 7, dt));
    }
    const free = !this.home.seat && !this.home.busy && !this.romvong.on,
      k = w.update(dt, free ? { x: sx * cy + sy * sn, z: -sx * sn + sy * cy } : { x: 0, z: 0 }),
      x = w.px + (w.x - w.px) * k,
      z = w.pz + (w.z - w.pz) * k,
      y = w.py + (w.y - w.py) * k,
      a = this.player,
      sp = w.speed;
    if (!w.goal && this.heading) this.heading = null;
    const posed = this.home.update(dt, w, a) || this.romvong.me(dt, w, a);
    if (!posed) {
      a.pos.set(x, y, z);
      a.yaw = w.yaw;
    }
    if (posed) this.airborne = false;
    else if (!w.grounded && (w.vy > 0 || this.airborne || y > groundAt(MAP_FLOORS, x, z, y) + 0.3)) {
      if (!this.airborne) {
        a.play('jumpAir', { fade: 0.1, restart: true });
        if (y < 1) this.world.puff(x, z, 3, 0.6);
        audio.jump();
      }
      this.airborne = true;
    } else {
      if (this.airborne) {
        this.airborne = false;
        a.play('land', { fade: 0.06, restart: true });
        if (y < 1) this.world.puff(x, z, 5, 0.9);
        audio.step({ v: 1.2 });
      }
      if (sp > 0.25 && !(a.current === 'land' && a.time < 0.1)) a.walk(0.14);
      else if (['walk', 'king', 'sitChat'].includes(a.current) || (a.current === 'land' && a.time > 0.45)) a.idle(0.22);
    }
    const went = Math.hypot(w.x - w.px, w.z - w.pz) > 1e-5 ? sp * dt : 0;
    this.walked += went;
    if (this.walked > 1.2) {
      this.walked = -1e9;
      this.hooks.moved();
    }
    if (w.grounded) this.strode += went;
    if (this.strode > 1.02) {
      this.strode = 0;
      audio.step({ v: 0.5, pan: Math.random() * 0.2 - 0.1 });
      if (sp > 3 && y < 0.05) this.world.puff(x, z, 1, 0.5);
    }
    // where we are
    const near = w.y > 1 ? null : nearest(w.x, w.z, this.near);
    if (near !== this.near) {
      this.near = near;
      this.hooks.near(near);
      const p = this.places.find((q) => q.spot.mode === near);
      if (p && this.t - p.greet > 6) {
        p.greet = this.t;
        if (STANDS(p.spot.mode)) {
          p.actor.play('wave', { fade: 0.2 });
          p.actor.pos.y = 0;
        }
        audio.hello();
      }
    }
    // the friends at their games
    const head = a.joint('head', v3());
    let look: THREE.Vector3 | null = null;
    for (const p of this.places) {
      const dx = w.x - p.spot.host[0],
        dz = w.z - p.spot.host[1],
        d = Math.hypot(dx, dz),
        greeting = this.t - p.greet < 1.7,
        seen = d < 46,
        props = p.actor.group.userData.props as THREE.Group | undefined;
      // far away, nobody needs to be drawn or moved
      p.sign.visible = p.ring.visible = seen;
      const body = seen ? this.dress(p.actor, p.who, p.spot.host[0], 0, p.spot.host[1]) : 'none';
      if (!seen) p.actor.show('none');
      if (props) props.visible = body !== 'none';
      if (!seen) continue;
      if (!greeting && p.actor.current === 'wave') p.actor.play(DOING[p.spot.mode], { fade: 0.25 });
      p.actor.lookAt = d < 5.5 ? head.clone() : null;
      p.actor.mood = d < 2.6 ? 'laugh' : 'grin';
      if (STANDS(p.spot.mode)) p.actor.turnTo(d < 3.4 ? Math.atan2(dx, dz) : p.home, dt, 5);
      p.owed += dt;
      if (body === 'close' || (body === 'far' && p.owed > (d < 20 ? 0.03 : 0.045))) {
        p.actor.update(p.owed);
        if (!greeting || p.spot.mode !== 'lort-antaek') p.step?.(p.owed, this.t);
        p.owed = 0;
      }
      const on = this.near === p.spot.mode,
        m = p.ring.material as THREE.MeshBasicMaterial;
      m.opacity += ((on ? 0.95 : 0.5) - m.opacity) * damp(8, dt);
      m.color.set(on ? '#f3c862' : '#fff3dc');
      p.ring.scale.setScalar(on && !reduced ? 1 + Math.sin(this.t * 4) * 0.02 : 1);
      // boards turn to face whoever is reading
      const cam = Math.atan2(
        c.at.x + Math.sin(c.yaw) * c.dist - p.sign.position.x,
        c.at.z + Math.cos(c.yaw) * c.dist - p.sign.position.z,
      );
      p.sign.rotation.y += wrap(cam - p.sign.rotation.y) * damp(6, dt);
      if (on) look = p.actor.joint('head', v3());
    }
    if (!posed) a.lookAt = this.fitting && !useShop.getState().back ? this.lens(c) : look;
    a.update(dt);
    this.trails.follow(a, this.clothes, a.pos, sp > 0.25 || this.romvong.on, this.fitting ? dt * 3 : dt);
    this.trails.update(dt);
    const shop = this.stall.update(dt, w, this.t, (q, id, px, pz) => this.dress(q, id, px, 0, pz)) && !near && !posed;
    if (useHome.getState().shop !== shop) useHome.setState({ shop });
    this.romvong.update(dt, w, !near && !posed && !useHome.getState().act, (q, id, px, pz) => this.dress(q, id, px, 0, pz));
    this.friends(dt, head);
    // guides
    const g = this.heading ? SPOTS[this.heading] : null;
    this.arrow.visible = !!g && this.near !== this.heading;
    if (g) this.arrow.position.set(g.x, 2.0 + (reduced ? 0 : Math.sin(this.t * 5) * 0.12), g.z);
    this.arrow.rotation.y = this.t * 2;
    this.target.visible = !!w.goal && !g;
    if (w.goal) this.target.position.set(w.goal.x, 0.016, w.goal.z);
    if (this.swing > 0) {
      this.swing -= dt;
      const b = this.bearing();
      if (b && c.free > 0.2) c.yaw = wrap(c.yaw - b.turn * damp(4.5, dt));
    }
    this.point.update(dt, x, y, z, { x: c.at.x + Math.sin(c.yaw) * c.dist, z: c.at.z + Math.cos(c.yaw) * c.dist }, reduced);
    // camera: behind you, turning gently as you turn, never through a wall
    if (!reduced && c.free > 1.1 && sp > 0.8) {
      const behind = wrap(w.yaw + Math.PI - c.yaw),
        side = Math.sin(behind);
      c.yaw = wrap(c.yaw + side * damp(w.goal ? 1.6 : 0.75, dt) * Math.min(1, sp / WALK.run));
    }
    const inside = indoors(w.x, w.y, w.z),
      up = upstairs(w.x, w.y, w.z),
      fit = this.fitting,
      pitch = fit ? 0.1 : up ? Math.max(c.pitch, 0.42) : c.pitch,
      reach = fit ? (narrow ? 2.8 : 3.3) : Math.min(c.want, inside ? 4.9 : 9) * (narrow ? 1.18 : 1),
      want = up
        ? reach
        : Math.min(
            clearDistance(
              x,
              z,
              Math.sin(c.yaw),
              Math.cos(c.yaw),
              reach * Math.cos(pitch),
              this.blocks,
              y + 1.3,
              Math.tan(pitch),
            ) / Math.cos(pitch),
            reach,
          );
    this.home.cutaway(w, c.yaw);
    c.tilt += (pitch - c.tilt) * damp(6, dt);
    c.dist += (want - c.dist) * damp(want < c.dist ? 14 : 3.5, dt);
    // a jump moves the picture less than climbing the steps does
    const base = groundAt(MAP_FLOORS, x, z, y + 0.05);
    head.set(x, (fit ? 1.08 : 1.28) + base + (y - base) * 0.45, z);
    c.at.lerp(head, damp(reduced ? 60 : 12, dt));
    if (this.titled) {
      const t = reduced ? 0 : this.t;
      c.yaw = Math.sin(t * 0.11) * 0.5;
      c.tilt = 0.2;
      c.dist = narrow ? 9.4 : 7.6;
      // leave room for the buttons: on the left of a wide screen, at the bottom of a tall one
      const s = narrow ? 0 : 2.1;
      c.at.set(TABLE.x - Math.cos(c.yaw) * s, narrow ? 0.1 : 1.45, TABLE.z + Math.sin(c.yaw) * s);
    }
    this.world.focusShadow(c.at.x - Math.sin(c.yaw) * 4, c.at.z - Math.cos(c.yaw) * 4, 13);
    this.world.lamps(c.at.x, c.at.z);
  }
  private lens(c: Village['cam']) {
    return v3(c.at.x + Math.sin(c.yaw) * c.dist, c.at.y + 0.3, c.at.z + Math.cos(c.yaw) * c.dist);
  }
  dispose() {
    this.token++;
    this.stall.close();
    this.home.dispose();
    this.point.dispose();
    this.romvong.dispose();
    this.player?.dispose();
    this.places.forEach((p) => this.drop(p));
    this.places = [];
    [...this.folk.keys()].forEach((id) => this.part(id));
    disposeTree(this.root);
  }
}
