import { advance, enqueue } from '@/games/core/loop';
import * as THREE from 'three';
import { createSim } from '@/games/registry';
import type { Cmd, GameEvent, AvatarId, GameModeId, MatchConfig, Sim, VariantId } from '@/games/core/types';
import { STEP } from '@/games/core/types';
import type { KouhState } from '@/games/kouh-traloak/sim';
import { audio } from '@/audio/engine';
import type { BaseSim } from '@/games/core/base';
import { NetLoop, type Packet } from '@/net/loop';
import { readWear } from '@/shop/goods';
import { dressUp } from './wear';
import { Actor } from './actor';
import { loadGlb } from './assets';
import { disposeTree, EVERYONE, type CastId, type GameView, type Shot, type ViewFactory } from './view';
import { Village } from './village';
import { type Quality, World } from './world';
import { asset } from '@/url';
import { GROUPS, placeOf } from '@/village/map';

const VIEWS: Record<GameModeId, () => Promise<{ createView: unknown }>> = {
  'chol-chhoung': () => import('@/games/chol-chhoung/scene'),
  'bos-angkunh': () => import('@/games/bos-angkunh/scene'),
  'teanh-proat': () => import('@/games/teanh-proat/scene'),
  'leak-kanseng': () => import('@/games/leak-kanseng/scene'),
  'chab-kon-khlaeng': () => import('@/games/chab-kon-khlaeng/scene'),
  'sdaech-chong': () => import('@/games/sdaech-chong/scene'),
  'kouh-traloak': () => import('@/games/kouh-traloak/scene'),
  'lort-antaek': () => import('@/games/lort-antaek/scene'),
  'kham-pekuok': () => import('@/games/kham-pekuok/scene'),
  'ram-kaoey': () => import('@/games/ram-kaoey/scene'),
  'boum-teuk': () => import('@/games/boum-teuk/scene'),
  pongrat: () => import('@/games/pongrat/scene'),
  'lout-bav': () => import('@/games/lout-bav/scene'),
  'dandeum-sloek': () => import('@/games/dandeum-sloek/scene'),
  'veay-kaom': () => import('@/games/veay-kaom/scene'),
};
interface Layer {
  sim: Sim;
  view: GameView;
  root: THREE.Group;
  crowd: Actor[];
  acc: number;
  clock: number;
  queue: { due: number; cmd: Cmd }[];
  doneFor: number;
  cfg: MatchConfig;
  /** set when people play from separate phones */ net?: NetLoop;
}
export interface Insets {
  l: number;
  r: number;
  t: number;
  b: number;
}
export interface DirectorHooks {
  onEvents(ev: GameEvent[], sim: Sim): void;
  onFrame(): void;
  running(): boolean;
  latency(): number;
  reduced(): boolean;
  near(m: GameModeId | null): void;
  moved(): void;
  shop(): void;
}
const textures = new THREE.TextureLoader(),
  portraits = new Map<string, THREE.Texture>();
const portrait = (id: string) => {
  let t = portraits.get(id);
  if (!t) {
    t = textures.load(asset(`/portraits/${id}.webp`));
    t.colorSpace = THREE.SRGBColorSpace;
    portraits.set(id, t);
  }
  return t;
};

/** One renderer, one clock. Owns the courtyard, the live match, the preview, and the camera. */
export class Director {
  readonly world: World;
  readonly village: Village;
  match: Layer | null = null;
  demo: Layer | null = null;
  private token = { match: 0, demo: 0 };
  private cam = { at: new THREE.Vector3(0, 1, 0), yaw: -0.3, pitch: 0.2, dist: 14, fov: 34, set: false };
  private size = { w: 1, h: 1 };
  private insets: Insets = { l: 0, r: 0, t: 0, b: 0 };
  private frameAt = 0;
  quality: Quality;
  ready = false;
  private freeze = 0;
  disposed = false;
  debugOrbit: number | null = null;
  /** tests only: draw as often as possible */ unlimited = false;
  /** tests only: run the same fixed steps faster */ speed = 1;
  readonly stats = { ms: 16, worst: 0, frames: 0 };
  private listeners = new Set<(dt: number) => void>();
  constructor(
    readonly scene: THREE.Scene,
    readonly camera: THREE.PerspectiveCamera,
    readonly gl: THREE.WebGLRenderer,
    readonly hooks: DirectorHooks,
    quality: Quality,
  ) {
    this.quality = quality;
    this.world = new World(scene, gl, quality);
    this.village = new Village(this.world, {
      make: async (id, k) =>
        k === 'far'
          ? new Actor(await loadGlb(`${id}-far`), id, { light: true })
          : new Actor(await loadGlb(this.body(id, true)), id),
      closer: (id) => loadGlb(this.body(id, false)),
      near: (m) => hooks.near(m),
      moved: () => hooks.moved(),
      shop: () => hooks.shop(),
      reduced: () => hooks.reduced(),
    });
    scene.add(this.village.root);
    this.village.show(false);
  }
  async boot(avatar: AvatarId, walk: boolean) {
    await this.world.load();
    if (walk) await this.village.build(avatar);
    this.staging();
    if (walk) await this.warm();
    this.ready = true;
  }
  /** Prepare every surface before the first picture, or the first seconds of walking would stutter. */
  private async warm() {
    this.village.update(0.001, this.size.w < this.size.h);
    this.world.cull(this.camera);
    await this.compile(this.scene, 4000);
  }
  private compile(what: THREE.Object3D, ms = 1500) {
    return Promise.race([
      this.gl.compileAsync(what, this.camera, this.scene).catch(() => {}),
      new Promise((r) => setTimeout(r, ms)),
    ]);
  }
  /** Walking is what happens whenever no game and no demonstration is on. */
  private staging() {
    // a match is played in the middle of the scene, so the whole map moves until its own place is there
    const l = this.top,
      p = l ? placeOf(l.cfg.mode) : { x: 0, z: 0 };
    if (this.world.land.position.x !== -p.x || this.world.land.position.z !== -p.z) {
      this.world.stand(p.x, p.z);
      this.cut();
    }
    const on = !l && !!this.village.player;
    if (this.village.root.visible === on) return;
    this.village.show(on);
    this.cut();
  }
  async walkAs(avatar: AvatarId) {
    if (!this.village.player) await this.village.build(avatar);
    else if (this.village.avatar !== avatar) await this.village.cast(avatar);
    if (!this.disposed) this.staging();
  }
  /** Per-frame subscription for flat overlays that follow the simulation, such as the beat lanes. */
  subscribe(f: (dt: number) => void) {
    this.listeners.add(f);
    return () => {
      this.listeners.delete(f);
    };
  }
  resize(w: number, h: number) {
    this.size = { w: Math.max(1, w), h: Math.max(1, h) };
  }
  setInsets(i: Insets) {
    this.insets = i;
  }
  setQuality(q: Quality) {
    this.quality = q;
    this.world.setQuality(q);
  }
  /** Which model of a person this device gets: sculpted, lighter, or light enough for a phone. */
  private body(id: CastId, hi: boolean) {
    return this.quality !== 'high' ? `${id}-mid` : hi ? id : `${id}-lo`;
  }
  get top() {
    return this.demo ?? this.match;
  }

  private async build(cfg: MatchConfig, demo: boolean, alive: () => boolean): Promise<Layer | null> {
    const root = new THREE.Group(),
      used = new Set<CastId>(),
      made: Actor[] = [];
    const [sim, mod] = await Promise.all([createSim(cfg), VIEWS[cfg.mode]()]);
    if (!alive()) {
      sim.dispose();
      return null;
    }
    // everybody brings what they wear from the village; twins are dressed in the order they stand
    const wears = cfg.players.filter((p) => p.wear?.length).map((p) => [p.avatar as string, readWear(p.wear)] as const);
    const make = async (id: CastId, hi: boolean) => {
      used.add(id);
      const k = wears.findIndex((w) => w[0] === id),
        wear = k < 0 ? null : wears.splice(k, 1)[0][1];
      const g = await loadGlb(this.body(id, hi));
      const a = new Actor(g, id);
      if (wear) dressUp(a, wear);
      made.push(a);
      return a;
    };
    try {
      const view = await (mod.createView as ViewFactory)(
        {
          root,
          world: this.world,
          cfg,
          demo,
          actor: (id, hi = true) => make(id, hi),
          portrait,
          reduced: () => this.hooks.reduced(),
          narrow: () => this.size.w < this.size.h,
        },
        sim,
      );
      const crowd: Actor[] = [];
      if (alive() && this.quality !== 'low') {
        const free = EVERYONE.filter((e) => !used.has(e)).slice(0, 3);
        const seats = benches(cfg.mode);
        await Promise.all(
          free.slice(0, seats.length).map(async (id, i) => {
            const a = await make(id, false);
            const [x, z] = seats[i];
            a.teleport(x, z, [0.1, -0.15, 0.25][i], 0.02).play('king', { fade: 0 });
            a.mood = 'grin';
            a.lookAt = new THREE.Vector3(0, 1, 0);
            crowd[i] = a;
            root.add(a.group);
          }),
        );
      }
      if (!alive()) {
        view.dispose();
        made.forEach((a) => a.dispose());
        sim.dispose();
        return null;
      }
      await this.compile(root);
      if (!alive()) {
        view.dispose();
        made.forEach((a) => a.dispose());
        sim.dispose();
        return null;
      }
      return { sim, view, root, crowd: crowd.filter(Boolean), acc: 0, clock: 0, queue: [], doneFor: 0, cfg };
    } catch (e) {
      made.forEach((a) => a.dispose());
      sim.dispose();
      throw e;
    }
  }
  private drop(l: Layer | null) {
    if (!l) return;
    l.view.dispose();
    l.crowd.forEach((a) => a.dispose());
    // the actors have left with their shared meshes, so whatever remains belongs to this scene
    disposeTree(l.root);
    l.root.removeFromParent();
    l.sim.dispose();
  }
  async openMatch(cfg: MatchConfig, me = 0) {
    const t = ++this.token.match;
    this.closeDemo();
    const l = await this.build(cfg, false, () => t === this.token.match && !this.disposed);
    if (!l) return false;
    if (cfg.online)
      l.net = new NetLoop(
        l.sim as BaseSim<unknown>,
        me,
        cfg.players.flatMap((p, i) => (p.kind === 'human' ? [i] : [])),
      );
    this.drop(this.match);
    this.match = l;
    this.scene.add(l.root);
    this.staging();
    audio.flush();
    return true;
  }
  receive(from: number, k: Packet) {
    const m = this.match;
    m?.net?.receive(from, k);
  }
  /** A friend went away in the middle: the computer plays on for them. */
  gone(who: number, k: Packet) {
    this.match?.net?.gone(who, k);
  }
  closeMatch() {
    this.token.match++;
    this.drop(this.match);
    this.match = null;
    this.staging();
    audio.flush();
  }
  /** The looping preview. It is the real game played by two bots, so what you see is what you get. */
  async openDemo(mode: GameModeId, variant: VariantId = 'classic', seed?: number) {
    const t = ++this.token.demo,
      mk = (av: 'dara' | 'sreypov', i: 0 | 1) => ({
        id: `demo${i}`,
        displayName: av,
        avatar: av,
        team: i,
        kind: 'bot' as const,
        ready: true,
      });
    const cfg: MatchConfig = {
      matchId: `demo-${t}`,
      mode,
      variant,
      players: [mk('dara', 0), mk('sreypov', 1)],
      difficulty: 'normal',
      assist: false,
      practice: false,
      seed: seed ?? (mode === 'chol-chhoung' && variant === 'main' ? await firstCatchSeed(t) : 20 + t * 7),
    };
    const l = await this.build(cfg, true, () => t === this.token.demo && !this.disposed);
    if (!l) return false;
    this.drop(this.demo);
    this.demo = l;
    this.scene.add(l.root);
    this.freeze = 0;
    if (this.match) this.match.root.visible = false;
    this.staging();
    return true;
  }
  closeDemo() {
    this.token.demo++;
    this.drop(this.demo);
    this.demo = null;
    if (this.match) this.match.root.visible = true;
    this.staging();
  }

  /** Actions carry the moment they happened. They are applied at the matching fixed step, so 30 and 60 fps agree. */
  command(cmd: Cmd, at = performance.now()) {
    const m = this.match;
    if (!m) return;
    if (m.net) {
      if (cmd.t === 'ready' || this.hooks.running()) m.net.press(cmd, (at - this.frameAt) / 1000);
      return;
    }
    if (!this.hooks.running()) {
      if (cmd.t === 'up') m.sim.input(m.sim.hud.turn, cmd);
      return;
    }
    if (cmd.t === 'choose' || cmd.t === 'ready' || cmd.t === 'set' || cmd.t === 'axis') {
      m.sim.input(m.sim.hud.turn, cmd);
      return;
    }
    enqueue(m, cmd, (at - this.frameAt) / 1000);
  }
  /** Let go of everything, for handoffs, pauses and lost focus. */
  release() {
    const m = this.match;
    if (!m) return;
    m.queue = [];
    if (m.net) {
      m.net.release();
      return;
    }
    for (const k of ['left', 'right', 'up', 'down', 'alt'] as const) m.sim.input(m.sim.hud.turn, { t: 'up', k });
    m.sim.input(m.sim.hud.turn, { t: 'axis', x: 0, y: 0 });
  }
  private advance(l: Layer, dt: number, live: boolean, run: boolean) {
    const n = l.net;
    if (n) {
      const ev = n.frame(dt, run, { speed: this.speed, latency: this.hooks.latency(), onTick: () => l.view.tick?.() });
      l.acc = n.acc;
      return ev;
    }
    if (!run || l.sim.done) return [];
    return advance(l, dt, { speed: this.speed, latency: live ? this.hooks.latency() : 0, onTick: () => l.view.tick?.() });
  }
  frame(dtReal: number) {
    const now = performance.now(),
      dt = Math.min(dtReal, 0.1);
    this.frameAt = now;
    const k = Math.min(1, dtReal * 1.5);
    this.stats.ms += (dtReal * 1000 - this.stats.ms) * k;
    this.stats.frames++;
    const l = this.top;
    if (!this.ready) return;
    const reduced = this.hooks.reduced();
    this.world.reduced = reduced;
    this.world.update(dt, this.camera);
    if (l) {
      const isMatch = l === this.match,
        run = isMatch ? this.hooks.running() : !reduced || this.freeze < 0.9;
      if (!isMatch) this.freeze += dt;
      let step = dt;
      if (isMatch && run && !l.net && l.cfg.mode === 'kouh-traloak') step = this.follow(l, dt);
      const ev = this.advance(l, step, isMatch, run);
      if (ev.length) {
        l.view.events(ev);
        this.cheer(l, ev);
        if (isMatch) audio.events(l.cfg.mode, ev, 1);
      }
      if (isMatch && run && l.cfg.mode === 'kouh-traloak') this.beats(l);
      const still = !isMatch && reduced && this.freeze > 1.2;
      if (!still) {
        l.view.update(dt, run || l.net ? Math.min(1, l.acc / STEP) : 1, now / 1000);
        l.crowd.forEach((a) => a.update(dt));
      }
      if (isMatch && (run || l.net) && (ev.length || l.sim.handoff || l.sim.done)) this.hooks.onEvents(ev, l.sim);
      if (!isMatch && l.sim.done) {
        l.doneFor += dt;
        if (l.doneFor > 2.6) {
          l.doneFor = 0;
          l.sim.reset();
        }
      }
      this.aim(
        l.view.shot(
          (this.size.w - this.insets.l - this.insets.r) / Math.max(1, this.size.h - this.insets.t - this.insets.b) < 1.1,
        ),
        dt,
        reduced,
      );
    } else if (this.village.root.visible) {
      this.village.update(dt, this.size.w < this.size.h);
      const v = this.village.cam;
      Object.assign(this.cam, { yaw: v.yaw, pitch: v.tilt, dist: v.dist, fov: 46, set: false });
      this.cam.at.copy(v.at);
      this.shoot();
    }
    this.world.cull(this.camera);
    this.hooks.onFrame();
    this.listeners.forEach((f) => f(dt));
  }
  /** Rhythm runs on the audio clock: nudge the step so drift never builds up. */
  private sync: { a: number; s: number } | null = null;
  private follow(l: Layer, dt: number) {
    const n = audio.now;
    if (n === null) {
      this.sync = null;
      return dt;
    }
    const s = l.clock + l.acc;
    if (!this.sync || Math.abs(n - this.sync.a - (s - this.sync.s)) > 0.12) {
      this.sync = { a: n, s };
      return dt;
    }
    const err = n - this.sync.a - (s + dt - this.sync.s);
    return Math.max(0, dt + err * 0.12);
  }
  private beats(l: Layer) {
    const s = l.sim.snapshot() as KouhState,
      list: { t: number; strong: boolean; i: number }[] = [];
    s.chart.phrases.forEach((p, pi) => {
      const n = s.claps ? 9 : Math.ceil((s.chart.end - p.t) / p.beat),
        k0 = Math.max(s.claps ? -2 : 0, Math.floor((s.time - p.t) / p.beat));
      for (let k = k0; k < Math.min(n, k0 + 3); k++)
        list.push({ t: p.t + k * p.beat, strong: s.claps ? k < 0 : k % 4 === 0, i: pi * 1000 + k + 10 + s.player * 100000 });
    });
    audio.beats(s.time, list);
  }
  private cheer(l: Layer, ev: GameEvent[]) {
    for (const e of ev)
      if (['catch', 'tag', 'clear', 'seat', 'reclaim', 'blocked', 'match', 'win', 'safe', 'finish'].includes(e.type))
        l.crowd.forEach((a, i) => {
          a.mood = 'laugh';
          void i;
        });
  }

  /** Fit the requested box inside the part of the canvas that no panel covers, then ease there. */
  private aim(s: Shot, dt: number, reduced: boolean) {
    const { w, h } = this.size,
      i = this.insets,
      aw = Math.max(80, w - i.l - i.r),
      ah = Math.max(80, h - i.t - i.b),
      tan = Math.tan((s.fov * Math.PI) / 360),
      dist = Math.max(s.h / 2 / tan, (s.w / 2 / tan) * (ah / aw)),
      c = this.cam,
      k = !c.set ? 1 : 1 - Math.exp(-(reduced ? 60 : (s.ease ?? 5) * 1.5) * dt);
    c.set = true;
    c.at.lerp(s.at, k);
    c.yaw += Math.atan2(Math.sin(s.yaw - c.yaw), Math.cos(s.yaw - c.yaw)) * k;
    c.pitch += (s.pitch - c.pitch) * k;
    c.dist += (dist - c.dist) * k;
    c.fov += (s.fov - c.fov) * k;
    this.shoot();
  }
  /** Point the real camera along the current framing, keeping the subject clear of any panel. */
  private shoot() {
    const { w, h } = this.size,
      i = this.insets,
      c = this.cam,
      aw = Math.max(80, w - i.l - i.r),
      ah = Math.max(80, h - i.t - i.b),
      yaw = c.yaw + (this.debugOrbit ?? 0),
      cam = this.camera;
    cam.position.set(
      c.at.x + Math.sin(yaw) * Math.cos(c.pitch) * c.dist,
      Math.max(0.25, c.at.y + Math.sin(c.pitch) * c.dist),
      c.at.z + Math.cos(yaw) * Math.cos(c.pitch) * c.dist,
    );
    cam.lookAt(c.at);
    const f = ah / 2 / Math.tan((c.fov * Math.PI) / 360);
    cam.fov = (Math.atan(h / 2 / f) * 360) / Math.PI;
    cam.aspect = w / h;
    cam.near = 0.15;
    cam.far = 240;
    cam.setViewOffset(w, h, -(i.l + aw / 2 - w / 2), -(i.t + ah / 2 - h / 2), w, h);
    cam.updateProjectionMatrix();
  }
  /** Turn a screen drag into metres on the court, along what the player actually sees. */
  ground(dx: number, dy: number) {
    const s = 2.1 / (0.3 * Math.min(this.size.w, this.size.h)),
      y = this.cam.yaw;
    return { x: (dx * Math.cos(y) + dy * Math.sin(y)) * s, z: (-dx * Math.sin(y) + dy * Math.cos(y)) * s };
  }
  /** A tap on the village: on a sign it means "take me there", on the ground it means "walk here". */
  tap(px: number, py: number) {
    if (!this.village.root.visible) return;
    this.village.tap(new THREE.Vector2((px / this.size.w) * 2 - 1, 1 - (py / this.size.h) * 2), this.camera);
  }
  cut() {
    this.cam.set = false;
  }
  dispose() {
    this.disposed = true;
    this.closeDemo();
    this.closeMatch();
    this.village.dispose();
    this.world.dispose();
    this.listeners.clear();
  }
}
/** Places on the benches behind a game, for friends who came to watch. */
function benches(m: GameModeId): [number, number][] {
  const p = placeOf(m);
  if (p.id === 'green')
    return [
      [2.35, -7.62],
      [3.3, -7.6],
      [-4.3, -8.12],
    ];
  return GROUPS.find((g) => g.id === p.id)!
    .things.filter((q) => q.kind === 'bench' && q.z - p.z < -6)
    .flatMap((q) => [-0.48, 0.45].map((k): [number, number] => [q.x - p.x + k, q.z - p.z + 0.07]))
    .slice(0, 3);
}
/** Open the page on a clean catch, which is the moment the whole game is about. */
async function firstCatchSeed(t: number) {
  const { CholSim } = await import('@/games/chol-chhoung/sim');
  for (let s = 11 + t; s < 60 + t; s++) {
    const c = new CholSim({
      matchId: 'x',
      mode: 'chol-chhoung',
      variant: 'main',
      difficulty: 'normal',
      assist: false,
      practice: false,
      seed: s,
      players: (['dara', 'sreypov'] as const).map((a, i) => ({
        id: a,
        displayName: a,
        avatar: a,
        team: i as 0 | 1,
        kind: 'bot',
        ready: true,
      })),
    });
    for (let k = 0; k < 400; k++) {
      const e = c.fixedStep().find((x) => x.type === 'catch' || x.type === 'tag' || x.type === 'miss');
      if (e) {
        if (e.type === 'catch') return s;
        break;
      }
    }
  }
  return 11;
}
