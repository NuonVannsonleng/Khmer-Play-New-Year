import type { GameEvent, GameModeId } from '@/games/core/types';

type Opt = { at?: number; v?: number; pan?: number; rate?: number };
export type Bus = 'interface' | 'effects' | 'crowd' | 'ambience' | 'voice';
/** Resting level of every channel, before the player's own sliders. `voice` carries recordings of real people and nothing else. */
const MIX: Record<Bus, number> = { interface: 0.7, effects: 1, crowd: 0.72, ambience: 0.5, voice: 1 };
/** Every sound effect is synthesised here; the only recordings are the narrators. No songs. Nothing plays until a user gesture unlocks the context. */
class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private bus!: Record<Bus, GainNode>;
  private route: Bus = 'effects';
  private levels = { effects: 1, ambience: 0.6, voice: 1 };
  private beatBus!: GainNode;
  private noise!: AudioBuffer;
  private muted = false;
  private failed = false;
  private voices = 0;
  /** Returns false when the browser refuses audio; the game carries on with its visual cues. */
  unlock(): boolean {
    if (this.failed) return false;
    if (!this.ctx) {
      try {
        const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!C) throw new Error('no audio');
        const c = new C({ latencyHint: 'interactive' });
        this.ctx = c;
        const comp = c.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.ratio.value = 4;
        // nothing leaves louder than this, however many things land at once
        const limit = c.createDynamicsCompressor();
        limit.threshold.value = -2;
        limit.knee.value = 0;
        limit.ratio.value = 20;
        limit.attack.value = 0.002;
        limit.release.value = 0.08;
        this.master = c.createGain();
        this.master.gain.value = this.muted ? 0 : 0.8;
        this.master.connect(comp).connect(limit).connect(c.destination);
        this.bus = {} as Record<Bus, GainNode>;
        for (const k of Object.keys(MIX) as Bus[]) {
          const g = c.createGain();
          g.gain.value = this.level(k);
          g.connect(this.master);
          this.bus[k] = g;
        }
        this.beatBus = c.createGain();
        this.beatBus.connect(this.bus.effects);
        this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
        const d = this.noise.getChannelData(0);
        let s = 1;
        for (let i = 0; i < d.length; i++) {
          s = (s * 16807) % 2147483647;
          d[i] = (s / 2147483647) * 2 - 1;
        }
      } catch {
        this.failed = true;
        this.ctx = null;
        return false;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
    return true;
  }
  mute(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.015);
  }
  private level(k: Bus) {
    return MIX[k] * (k === 'ambience' ? this.levels.ambience : k === 'voice' ? this.levels.voice : this.levels.effects);
  }
  setLevels(l: { effects: number; ambience: number; voice: number }) {
    this.levels = { ...l };
    if (this.ctx)
      for (const k of Object.keys(MIX) as Bus[]) this.bus[k].gain.setTargetAtTime(this.level(k), this.ctx.currentTime, 0.03);
  }
  /** Play `fn` on another channel. */
  private on(k: Bus, fn: () => void) {
    const was = this.route;
    this.route = k;
    fn();
    this.route = was;
  }
  /** Friends and breeze step back while something has to be heard. */
  private duck(sec = 0.5) {
    const t = this.ctx!.currentTime;
    for (const k of ['crowd', 'ambience'] as const) {
      const g = this.bus[k].gain;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(this.level(k) * 0.35, t, 0.03);
      g.setTargetAtTime(this.level(k), t + sec, 0.2);
    }
  }
  /* ---- narrators ---- */
  private clips = new Map<string, Promise<AudioBuffer>>();
  private speaking: AudioBufferSourceNode | null = null;
  private turn = 0;
  private clip(url: string) {
    let b = this.clips.get(url);
    if (!b) {
      const c = this.ctx!;
      b = fetch(url)
        .then((r) => {
          if (!r.ok) throw new Error(`voice ${r.status}`);
          return r.arrayBuffer();
        })
        .then((a) => c.decodeAudioData(a));
      b.catch(() => this.clips.delete(url));
      this.clips.set(url, b);
    }
    return b;
  }
  /** Fetch a line early so the next one follows without a gap. */
  prepare(url: string) {
    if (this.ctx) void this.clip(url).catch(() => {});
  }
  /** Plays one spoken line. Resolves true when it was heard to the end, false when it was cut short or could not play. */
  async say(url: string): Promise<boolean> {
    this.hush();
    // on an iPhone the silent switch would otherwise mute the narrator
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = 'playback';
    const t = this.turn;
    if (!this.unlock()) return false;
    try {
      const c = this.ctx!,
        buf = await this.clip(url);
      if (c.state !== 'running') await Promise.race([c.resume(), new Promise((r) => setTimeout(r, 400))]);
      if (t !== this.turn || (c.state as AudioContextState) !== 'running') return false;
      const n = c.createBufferSource();
      n.buffer = buf;
      n.connect(this.bus.voice);
      this.speaking = n;
      this.duck(buf.duration);
      return await new Promise<boolean>((done) => {
        n.onended = () => {
          if (this.speaking === n) this.speaking = null;
          done(t === this.turn);
        };
        n.start();
      });
    } catch {
      return false;
    }
  }
  hush() {
    this.turn++;
    const n = this.speaking;
    this.speaking = null;
    try {
      n?.stop();
    } catch {
      /* it had already finished */
    }
  }
  /* ---- the village: breeze, and now and then a small bird or a cricket. Designed, not recorded. ---- */
  private air: { stop: () => void } | null = null;
  ambience(on: boolean, night = false) {
    if (!on || !this.ctx) {
      this.air?.stop();
      this.air = null;
      return;
    }
    if (this.air || !this.ok()) return;
    const c = this.ctx,
      n = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain(),
      lfo = c.createOscillator(),
      depth = c.createGain();
    n.buffer = this.noise;
    n.loop = true;
    f.type = 'lowpass';
    f.frequency.value = night ? 320 : 460;
    g.gain.value = 0;
    g.gain.setTargetAtTime(0.055, c.currentTime, 1.2);
    lfo.frequency.value = 0.09;
    depth.gain.value = 0.022;
    lfo.connect(depth).connect(g.gain);
    n.connect(f).connect(g).connect(this.bus.ambience);
    n.start();
    lfo.start();
    const call = () => {
      if (!this.ok() || document.hidden) return;
      const t = c.currentTime,
        pan = Math.random() * 1.2 - 0.6;
      this.on('ambience', () => {
        if (night) for (let i = 0; i < 9; i++) this.tone(4300, 4250, 0.022, 0.035, 'sine', { at: t + i * 0.045, pan });
        else {
          const base = 2300 + Math.random() * 900,
            k = 2 + Math.floor(Math.random() * 3);
          for (let i = 0; i < k; i++) this.tone(base, base * (i % 2 ? 0.8 : 1.25), 0.09, 0.05, 'sine', { at: t + i * 0.15, pan });
        }
      });
    };
    const timer = window.setInterval(() => Math.random() < (night ? 0.5 : 0.3) && call(), 2600);
    this.air = {
      stop: () => {
        window.clearInterval(timer);
        g.gain.cancelScheduledValues(c.currentTime);
        g.gain.setTargetAtTime(0, c.currentTime, 0.12);
        n.stop(c.currentTime + 0.7);
        lfo.stop(c.currentTime + 0.7);
      },
    };
  }
  get now() {
    return this.ctx && this.ctx.state === 'running' ? this.ctx.currentTime : null;
  }
  get latency() {
    const c = this.ctx;
    return c ? c.outputLatency || c.baseLatency || 0 : 0;
  }
  private out(o: Opt, bus?: AudioNode) {
    const c = this.ctx!,
      g = c.createGain();
    g.gain.value = o.v ?? 1;
    if (o.pan) {
      const p = c.createStereoPanner();
      p.pan.value = Math.max(-0.6, Math.min(0.6, o.pan));
      g.connect(p).connect(bus ?? this.bus[this.route]);
    } else g.connect(bus ?? this.bus[this.route]);
    return g;
  }
  private ok() {
    return !!this.ctx && this.ctx.state === 'running' && this.voices < 48;
  }
  private tone(f: number, f2: number, dur: number, v: number, type: OscillatorType, o: Opt, bus?: AudioNode) {
    const c = this.ctx!,
      t = o.at ?? c.currentTime,
      n = c.createOscillator(),
      g = c.createGain();
    n.type = type;
    n.frequency.setValueAtTime(f, t);
    n.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    n.connect(g).connect(this.out(o, bus));
    this.voices++;
    n.onended = () => {
      this.voices--;
    };
    n.start(t);
    n.stop(t + dur + 0.02);
  }
  private hiss(
    f: number,
    q: number,
    dur: number,
    v: number,
    o: Opt,
    kind: BiquadFilterType = 'bandpass',
    f2 = f,
    attack = 0.004,
    bus?: AudioNode,
  ) {
    const c = this.ctx!,
      t = o.at ?? c.currentTime,
      n = c.createBufferSource(),
      b = c.createBiquadFilter(),
      g = c.createGain();
    n.buffer = this.noise;
    n.loop = true;
    b.type = kind;
    b.frequency.setValueAtTime(f, t);
    b.frequency.exponentialRampToValueAtTime(f2, t + dur);
    b.Q.value = q;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    n.connect(b).connect(g).connect(this.out(o, bus));
    this.voices++;
    n.onended = () => {
      this.voices--;
    };
    n.start(t, Math.random() * 0.8);
    n.stop(t + dur + 0.02);
  }
  tap() {
    if (this.ok()) this.on('interface', () => this.tone(420 + Math.random() * 30, 300, 0.05, 0.1, 'sine', {}));
  }
  /** A small open metal ring. A designed interaction sound, not a recording or claim of a Khmer instrument. */
  ring(o: Opt = {}) {
    if (!this.ok()) return;
    this.on('interface', () =>
      [1, 2.74, 5.38].forEach((k, i) => {
        this.tone(1180 * k, 1178 * k, [0.9, 0.5, 0.22][i], [0.075, 0.035, 0.016][i], 'sine', o);
        if (!i) this.tone(1187, 1185, 0.85, 0.05, 'sine', o);
      }),
    );
  }
  /** The same ring, damped straight away: back, close, cancel. */
  damp(o: Opt = {}) {
    if (!this.ok()) return;
    this.on('interface', () => {
      this.tone(1180, 1120, 0.07, 0.08, 'sine', o);
      this.tone(3230, 3000, 0.03, 0.03, 'sine', o);
    });
  }
  cloth(o: Opt = {}) {
    if (!this.ok()) return;
    const t = this.ctx!.currentTime;
    const k = 0.88 + Math.random() * 0.26;
    for (let i = 0; i < 5; i++) this.hiss((1500 - i * 130) * k, 0.8, 0.07, 0.2 * (1 - i * 0.14), { ...o, at: t + i * 0.055 });
  }
  whoosh(o: Opt = {}) {
    if (this.ok())
      this.hiss(460 + Math.random() * 90, 0.9, 0.28 + Math.random() * 0.08, 0.3, o, 'bandpass', 1400 + Math.random() * 260, 0.07);
  }
  thump(o: Opt = {}) {
    if (this.ok()) {
      const k = 0.92 + Math.random() * 0.16;
      this.tone(150 * k, 62 * k, 0.16, 0.55, 'sine', o);
      this.hiss(900, 0.7, 0.09, 0.28, o);
    }
  }
  seed(o: Opt = {}) {
    if (this.ok()) {
      const r = o.rate ?? 1;
      this.tone(2150 * r, 1900 * r, 0.045, 0.32, 'sine', o);
      this.tone(3380 * r, 3100 * r, 0.025, 0.18, 'triangle', o);
      this.hiss(3000, 2, 0.02, 0.22, o);
    }
  }
  skip(o: Opt = {}) {
    if (this.ok()) {
      this.hiss(700, 1, 0.06, 0.24, o);
      this.tone(310, 180, 0.05, 0.16, 'sine', o);
    }
  }
  rope(o: Opt = {}) {
    if (!this.ok()) return;
    const t = this.ctx!.currentTime;
    for (let i = 0; i < 4; i++) this.hiss(360 + i * 45, 9, 0.05, 0.42, { ...o, at: t + i * 0.022 });
  }
  shell(pitch = 0, o: Opt = {}, bus?: AudioNode) {
    if (!this.ok()) return;
    const r = 2 ** (pitch / 12) * (0.985 + Math.random() * 0.03);
    this.tone(560 * r, 520 * r, 0.11, 0.42, 'sine', o, bus);
    this.tone(1130 * r, 1050 * r, 0.06, 0.22, 'sine', o, bus);
    this.tone(1740 * r, 1690 * r, 0.03, 0.12, 'triangle', o, bus);
    this.hiss(1200 * r, 1.4, 0.03, 0.34, o, 'bandpass', 900, 0.002, bus);
  }
  drum(o: Opt = {}, bus?: AudioNode) {
    if (this.ok()) {
      const k = 1 + (Math.random() - 0.5) * 0.05;
      this.tone(148 * k, 60 * k, 0.28, 0.6, 'sine', o, bus);
      this.tone(296 * k, 190 * k, 0.09, 0.16, 'sine', o, bus);
      this.hiss(420, 0.8, 0.05, 0.16, o, 'lowpass', 200, 0.002, bus);
    }
  }
  tick(o: Opt = {}, bus?: AudioNode) {
    if (this.ok()) this.hiss(2600, 3, 0.03, 0.14, o, 'bandpass', 2400, 0.002, bus);
  }
  claps(n = 26, len = 1.1, o: Opt = {}) {
    if (!this.ok()) return;
    this.on('crowd', () => this.applause(n, len, o));
  }
  private applause(n: number, len: number, o: Opt) {
    const t = this.ctx!.currentTime;
    for (let i = 0; i < n; i++)
      this.hiss(900 + Math.random() * 1100, 1.3, 0.035, 0.1 + Math.random() * 0.1, {
        ...o,
        at: t + Math.random() * len * (0.35 + 0.65 * Math.random()),
        pan: Math.random() - 0.5,
      });
  }
  step(o: Opt = {}) {
    if (this.ok()) this.hiss(280 + Math.random() * 110, 0.8, 0.05 + Math.random() * 0.025, 0.2, o, 'lowpass', 160);
  }
  jump() {
    if (this.ok()) this.hiss(420, 0.9, 0.14, 0.16, {}, 'bandpass', 900);
  }
  /** A friend notices you: two soft wooden taps. */
  hello() {
    if (!this.ok()) return;
    const t = this.ctx!.currentTime;
    this.shell(3, { v: 0.35, at: t });
    this.shell(8, { v: 0.4, at: t + 0.12 });
  }
  /** Scarf on dry ground, nothing like a catch. */
  private flop(o: Opt = {}) {
    this.hiss(520, 0.6, 0.11, 0.3, o, 'lowpass', 180);
    this.hiss(1600, 0.8, 0.05, 0.08, o);
  }
  /** One half of a dry shell set down on earth. */
  private earth(pitch: number, o: Opt = {}) {
    const k = 2 ** (pitch / 12);
    this.tone(330 * k, 230 * k, 0.07, 0.3, 'sine', o);
    this.hiss(700 * k, 1.2, 0.05, 0.26, o, 'bandpass', 380);
  }
  /** Three short answers from a group: breathy, pitched, no words. */
  private answer(o: Opt = {}) {
    const t = this.ctx!.currentTime;
    this.on('crowd', () => {
      for (let i = 0; i < 6; i++)
        this.hiss(
          520 + i * 60,
          5,
          0.2,
          0.2,
          { ...o, at: t + 0.34 + Math.random() * 0.03, pan: i / 5 - 0.5 },
          'bandpass',
          430 + i * 50,
          0.03,
        );
    });
  }
  /** Short pentatonic pluck for results. Original figure. */
  /** A struck wooden bar over a hollow trough: the colour of a roneat, playing our own tune. */
  bar(semi: number, o: Opt = {}) {
    if (!this.ok()) return;
    const f = 440 * 2 ** (semi / 12);
    this.tone(f, f * 0.998, 0.42, 0.2, 'sine', o);
    this.tone(f * 2, f * 1.99, 0.2, 0.06, 'triangle', o);
    this.tone(f * 3.93, f * 3.9, 0.06, 0.05, 'sine', o);
    this.hiss(1800, 2, 0.015, 0.1, o);
  }
  /** Dance music, one beat at a time, so it stops the instant the game says so. */
  private tune(i: number, beat: number, v: number) {
    const t = this.ctx!.currentTime,
      A = [0, 3, 5, 7, 10, 7, 5, 3, 12, 10, 7, 5, 7, 5, 3, 0],
      B = [3, 5, 7, 10, 12, 10, 7, 10, 5, 7, 5, 3, 0, 3, -2, 0],
      line = Math.floor(i / 16) % 2 ? B : A,
      n = line[i % 16];
    this.bar(n, { v: 0.9 * v, at: t, pan: -0.15 });
    this.bar(n + (i % 4 === 3 ? 3 : 0), { v: 0.5 * v, at: t + beat / 2, pan: 0.15 });
    if (i % 2 === 0) this.bar(line[(i + 2) % 16] - 12, { v: 0.55 * v, at: t });
    if (i % 4 === 0) this.drum({ v: 0.55 * v, at: t });
    if (i % 4 === 2) {
      this.drum({ v: 0.28 * v, at: t });
      this.drum({ v: 0.2 * v, at: t + beat / 2 });
    }
    if (i % 2) this.tone(2380, 2360, 0.16, 0.035 * v, 'sine', { at: t });
  }
  /**
   * The band at the circle dance, half a beat at a time. The hand drum answers itself low and high, the way people sing it:
   * tak, ting, tak. The tune on the wooden bars is our own.
   */
  romvong(h: number, wait: number, v: number) {
    if (!this.ok() || v < 0.02) return;
    const t = this.ctx!.currentTime + wait,
      i = ((h % 64) + 64) % 64,
      q = i % 8,
      A = [7, 9, 12, 0, 9, 7, 4, 0, 2, 4, 7, 0, 4, 2, 0, 0, 7, 9, 12, 0, 14, 12, 9, 0, 7, 4, 2, 4, 0, 0, 0, 0],
      B = [12, 14, 16, 0, 14, 12, 9, 0, 12, 9, 7, 0, 9, 7, 4, 0, 2, 4, 7, 9, 7, 4, 2, 0, 4, 2, 0, -3, 0, 0, 0, 0],
      line = i < 32 ? A : B,
      n = line[i % 32];
    this.on('ambience', () => {
      if (q === 0 || q === 3 || q === 4) this.drum({ v: (q === 3 ? 0.7 : 1.15) * v, at: t });
      if (q === 2 || q === 6 || q === 7) {
        // the slap at the edge of the skin
        this.hiss(1500, 1.1, 0.045, (q === 7 ? 0.2 : 0.36) * v, { at: t }, 'bandpass', 900);
        this.tone(430, 360, 0.06, 0.2 * v, 'sine', { at: t });
      }
      // a small pair of cymbals on every beat: open, closed
      if (i % 2 === 0) this.tone(q % 4 ? 2950 : 2420, q % 4 ? 2940 : 2410, q % 4 ? 0.05 : 0.32, 0.045 * v, 'sine', { at: t });
      if (n || i % 32 === 28) {
        this.bar(n - 3, { v: 1.1 * v, at: t, pan: -0.15 });
        this.bar(n - 15, { v: 0.6 * v, at: t, pan: 0.15 });
      }
    });
  }
  /** A crisp mouthful. */
  private crunch(o: Opt = {}) {
    const t = this.ctx!.currentTime;
    for (let i = 0; i < 4; i++)
      this.hiss(1500 + Math.random() * 1600, 2.4, 0.03, 0.4 - i * 0.06, { ...o, at: t + i * (0.022 + Math.random() * 0.014) });
    this.tone(210, 120, 0.06, 0.2, 'sine', o);
  }
  /** Water: a few round bubbles that rise in pitch. */
  private glug(o: Opt = {}, n = 2) {
    const t = this.ctx!.currentTime;
    for (let i = 0; i < n; i++) {
      const f = 300 + Math.random() * 160;
      this.tone(f, f * 1.9, 0.075, 0.24, 'sine', { ...o, at: t + i * 0.08 });
    }
  }
  /** Friends shouting over each other, no words. */
  private shout(semi: number, o: Opt = {}) {
    const t = this.ctx!.currentTime,
      k = 2 ** (semi / 12);
    this.on('crowd', () => {
      for (let i = 0; i < 5; i++) {
        const f = (430 + i * 75) * k,
          at = t + Math.random() * 0.05;
        this.hiss(f, 7, 0.22, 0.5, { ...o, at }, 'bandpass', f * (semi > 2 ? 1.35 : 0.88), 0.03);
        this.hiss(f * 2.6, 6, 0.18, 0.22, { ...o, at }, 'bandpass', f * 2.3, 0.03);
      }
    });
  }
  private smash(o: Opt = {}) {
    const t = this.ctx!.currentTime;
    this.thump(o);
    this.hiss(2400, 0.7, 0.16, 0.6, o, 'bandpass', 900);
    for (let i = 0; i < 9; i++)
      this.tone(900 + Math.random() * 1700, 700 + Math.random() * 900, 0.05 + Math.random() * 0.06, 0.16, 'triangle', {
        ...o,
        at: t + 0.03 + Math.random() * 0.4,
        pan: Math.random() - 0.5,
      });
    this.hiss(3200, 0.6, 0.5, 0.12, { ...o, at: t + 0.06 }, 'highpass', 2400, 0.05);
  }
  /** A small bronze bell: uneven partials that beat against each other and fade slowly. */
  bell() {
    if (!this.ok()) return;
    (
      [
        [1, 3.2, 0.2],
        [1.006, 3, 0.12],
        [2.02, 2.1, 0.1],
        [2.74, 1.5, 0.08],
        [4.1, 0.8, 0.045],
        [5.43, 0.45, 0.03],
      ] as const
    ).forEach(([k, d, v]) => this.tone(523 * k, 521 * k, d, v, 'sine', {}));
  }
  /** Two coins meeting. */
  coin() {
    if (!this.ok()) return;
    const t = this.ctx!.currentTime;
    [1318, 1760, 2093].forEach((f, i) => {
      this.tone(f, f * 0.998, 0.28, 0.13, 'sine', { at: t + i * 0.07 });
      this.tone(f * 2.76, f * 2.75, 0.1, 0.04, 'sine', { at: t + i * 0.07 });
    });
  }
  chime(win: boolean) {
    if (!this.ok()) return;
    const t = this.ctx!.currentTime,
      n = win ? [0, 4, 7, 12, 9, 12] : [7, 4, 2, 0];
    n.forEach((k, i) => {
      const f = 392 * 2 ** (k / 12);
      this.tone(f, f * 0.995, 0.42, 0.18, 'triangle', { at: t + i * 0.11 });
      this.tone(f * 2.01, f * 2, 0.16, 0.06, 'sine', { at: t + i * 0.11 });
    });
  }

  /* ---- beat scheduling on the audio clock ---- */
  private scheduled = new Set<number>();
  /** Queue beats a little ahead. `offset` is audio time minus simulation time. */
  beats(simT: number, list: { t: number; strong: boolean; i: number }[]) {
    const n = this.now;
    if (n === null) return;
    for (const b of list) {
      const ahead = b.t - simT;
      if (ahead < -0.01 || ahead > 0.14 || this.scheduled.has(b.i)) continue;
      this.scheduled.add(b.i);
      const at = n + Math.max(0, ahead);
      if (b.strong) this.drum({ at, v: 0.55 }, this.beatBus);
      else this.tick({ at, v: 0.9 }, this.beatBus);
    }
  }
  /** Drop anything queued, for pause, hidden tabs and restarts. It is rebuilt from simulation time on resume. */
  flush() {
    this.scheduled.clear();
    if (!this.ctx) return;
    this.beatBus.disconnect();
    this.beatBus = this.ctx.createGain();
    this.beatBus.connect(this.bus.effects);
  }

  events(mode: GameModeId, ev: GameEvent[], quiet: number) {
    if (!this.ok()) return;
    if (ev.some((e) => ['drum', 'call', 'chant', 'tell', 'crouch', 'telegraph', 'launch'].includes(e.type))) this.duck();
    const o = (e: GameEvent, v = 1): Opt => ({ v: v * quiet, pan: e.x === undefined ? 0 : e.x / 9 });
    for (const e of ev)
      switch (e.type) {
        case 'beat':
          this.tune(e.i ?? 0, mode === 'ram-kaoey' ? 1 / 1.9 : 0.5, quiet);
          break;
        case 'music':
          if (e.flag === false) {
            // the sudden stop is the whole game, so it is marked
            this.drum({ v: quiet });
            this.hiss(2600, 1, 0.07, 0.2, { v: quiet });
          }
          break;
        case 'bite':
          this.crunch(o(e, e.flag ? 1 : 0.75));
          break;
        case 'bump':
          this.tone(260, 170, 0.1, 0.35, 'sine', { v: quiet });
          break;
        case 'gulp':
          this.glug({ v: 0.8 * quiet });
          break;
        case 'spill':
          this.hiss(2100, 0.9, 0.12, 0.16, { v: quiet }, 'bandpass', 1300);
          break;
        case 'cough':
          this.hiss(900, 1.5, 0.12, 0.6, { v: quiet }, 'bandpass', 420);
          this.hiss(2100, 0.8, 0.4, 0.3, { v: quiet, at: this.ctx!.currentTime + 0.04 }, 'bandpass', 1100);
          break;
        case 'poured':
          this.glug({ v: quiet }, 5);
          break;
        case 'swap':
          this.whoosh({ v: 0.7 * quiet });
          this.claps(10, 0.5, { v: quiet });
          break;
        case 'out':
          this.tone(392, 262, 0.3, 0.16, 'triangle', { v: quiet });
          break;
        case 'fall':
          this.flop({ v: quiet });
          this.thump({ v: 0.8 * quiet });
          break;
        case 'ask':
          this.shout(0, { v: 0.5 * quiet });
          break;
        case 'called':
          for (let i = 0; i <= (e.i ?? 0); i++) this.shell(5, { v: quiet, at: this.ctx!.currentTime + i * 0.16 });
          this.shout(4, { v: 0.7 * quiet });
          break;
        case 'grab':
          this.hiss(3000, 0.7, 0.16, 0.3, { v: quiet }, 'bandpass', 1900);
          break;
        case 'whistle':
          this.tone(2350, 2300, 0.28, 0.1, 'sine', { v: quiet });
          this.tone(2420, 2360, 0.28, 0.06, 'sine', { v: quiet });
          break;
        case 'spin':
          for (let i = 0; i < 6; i++) this.step({ v: quiet, at: this.ctx!.currentTime + i * 0.36 });
          this.shout(2, { v: 0.5 * quiet });
          break;
        case 'voice':
          // left is heard on the left, right on the right, and "hit it" is the highest
          this.shout([-1, -1, 1, -4, 7][e.i ?? 0], { v: quiet, pan: [-0.6, 0.6, 0, 0, 0][e.i ?? 0] });
          break;
        case 'swing':
          this.whoosh({ v: 1.1 * quiet });
          break;
        case 'whiff':
          this.thump({ v: 0.5 * quiet });
          this.answer({ v: quiet });
          break;
        case 'smash':
          this.smash({ v: quiet });
          this.claps(30, 1.3, { v: quiet });
          break;
        case 'grip':
          this.hiss(1200, 1, 0.06, 0.1, { v: quiet });
          break;
        case 'launch':
          if (mode === 'bos-angkunh') this.whoosh({ v: 0.5 * quiet });
          else {
            this.whoosh(o(e));
            this.cloth(o(e, 0.8));
          }
          break;
        case 'catch':
          this.thump(o(e, 0.7));
          this.cloth(o(e, 0.6));
          this.claps(12, 0.7, { v: quiet });
          break;
        case 'tag':
          this.thump(o(e));
          this.claps(14, 0.8, { v: 0.9 * quiet });
          break;
        case 'bounce':
          this.flop(o(e));
          break;
        case 'settle':
          this.cloth(o(e, 0.35));
          break;
        case 'chant':
          // a caller's drum and a group answer; the words are captions only, until a speaker approves a recording
          this.drum({ v: 0.55 * quiet });
          this.answer({ v: quiet });
          break;
        case 'brace':
          for (let i = 0; i < 3; i++) this.step({ v: 0.8 * quiet, at: this.ctx!.currentTime + i * 0.12, pan: i * 0.4 - 0.4 });
          this.rope({ v: 0.35 * quiet });
          break;
        case 'crouch':
          this.hiss(700, 1, 0.1, 0.12, { v: quiet }, 'bandpass', 420);
          break;
        case 'raise':
          this.hiss(1200, 0.8, 0.12, 0.2, { v: quiet }, 'bandpass', 2100, 0.03);
          break;
        case 'hands':
          this.hiss(1800, 1, 0.05, 0.1, { v: quiet });
          break;
        case 'knock':
          if (mode === 'kouh-traloak' && e.flag)
            this.earth((e.i ?? 0) % 2 ? 2 : -1, { v: quiet, pan: (e.i ?? 0) % 2 ? 0.25 : -0.25 });
          else if (mode === 'bos-angkunh') this.seed({ ...o(e, 0.5 + (e.v ?? 0.5) * 0.6), rate: 0.92 + Math.random() * 0.16 });
          else
            this.shell(mode === 'kouh-traloak' ? [0, 2, 5, 3, 7, 5, -2][e.i ?? 0] : 0, {
              v: (e.v ?? 1) * quiet,
              pan: (e.i ?? 0) % 2 ? 0.25 : -0.25,
            });
          break;
        case 'rivalKnock':
          if (e.flag) this.earth(-5, { v: 0.22 * quiet, pan: 0.5 });
          else this.shell(-5, { v: 0.22 * quiet, pan: 0.5 });
          break;
        case 'wobble':
        case 'stray':
          this.hiss(260, 2, 0.07, 0.2, { v: quiet }, 'lowpass');
          break;
        case 'skip':
          this.skip(o(e));
          break;
        case 'chous':
          // two hard seeds meeting, over a soft knee
          this.seed({ ...o(e, 0.9), rate: 0.82 });
          break;
        case 'tip':
          this.seed({ ...o(e, 0.6), rate: 0.7 });
          break;
        case 'clear':
          if (mode === 'bos-angkunh') this.claps(24, 1, { v: quiet });
          else {
            this.tone(660, 660, 0.09, 0.14, 'triangle', { v: quiet });
            if (e.flag) this.tone(990, 990, 0.12, 0.12, 'triangle', { at: this.ctx!.currentTime + 0.07, v: quiet });
          }
          break;
        case 'pull':
          this.rope({ v: (e.p ? 0.35 : 0.8) * quiet, pan: e.p ? 0.4 : -0.4 });
          break;
        case 'slip':
        case 'stumble':
          this.hiss(500, 0.8, 0.14, 0.24, { v: quiet }, 'bandpass', 250);
          break;
        case 'pulse':
          if (e.flag !== false) this.drum({ v: 0.34 * quiet });
          break;
        case 'drum':
          this.drum({ v: (e.v ?? 1) * quiet });
          break;
        case 'call':
          this.drum({ v: 0.7 * quiet });
          this.drum({ v: 0.8 * quiet, at: this.ctx!.currentTime + 0.5 });
          this.drum({ v: 0.9 * quiet, at: this.ctx!.currentTime + 1.0 });
          break;
        case 'surge':
        case 'botSurge':
          this.claps(18, 0.9, { v: quiet });
          this.drum({ v: quiet });
          break;
        case 'drop':
          this.cloth({ v: 0.5 * quiet });
          break;
        case 'warn':
          this.hiss(900, 4, 0.1, 0.08, { v: quiet });
          break;
        case 'notice':
          this.tone(520, 880, 0.14, 0.22, 'triangle', { v: quiet });
          break;
        case 'step':
          this.step({ v: quiet });
          break;
        case 'seat':
        case 'reclaim':
        case 'safe':
        case 'win':
        case 'finish':
          this.claps(26, 1.1, { v: quiet });
          break;
        case 'beaten':
          // a soft cloth on a back, and everybody laughs
          this.cloth({ v: 0.9 * quiet });
          this.thump({ v: 0.55 * quiet });
          break;
        case 'tagged':
        case 'tail':
        case 'touch':
          this.thump({ v: 0.6 * quiet });
          break;
        case 'telegraph':
          this.hiss(600, 2, 0.2, 0.14, { v: quiet }, 'bandpass', 1100, 0.1);
          break;
        case 'dash':
          this.whoosh({ v: 0.9 * quiet });
          break;
        case 'block':
          this.hiss(1100, 1, 0.06, 0.12, { v: quiet });
          break;
        case 'blocked':
          this.thump({ v: 0.9 * quiet });
          this.claps(8, 0.4, { v: quiet });
          break;
        case 'whisper':
          for (let i = 0; i < 4; i++) this.hiss(3200, 1.5, 0.12, 0.05, { v: quiet, at: this.ctx!.currentTime + 0.9 + i * 0.17 });
          break;
        case 'stepped':
          for (let i = 0; i < 3; i++) this.step({ v: quiet, at: this.ctx!.currentTime + i * 0.25 });
          break;
        case 'match':
          this.claps(24, 1, { v: quiet });
          this.drum({ v: 0.8 * quiet });
          break;
        case 'nomatch':
          this.drum({ v: 0.5 * quiet });
          this.claps(10, 0.7, { v: quiet });
          break;
        case 'pose':
          this.shell([7, 0, 4, -5][e.i ?? 0], { v: 0.5 * quiet });
          break;
        case 'decree':
        case 'mult':
          this.tone(523, 784, 0.16, 0.14, 'triangle', { v: quiet });
          break;
        case 'jump':
          this.hiss(420, 0.9, 0.14, 0.2, { v: quiet }, 'bandpass', 900);
          break;
        case 'land':
          this.step({ v: 1.3 * quiet });
          break;
        case 'tell':
          this.hiss(1500, 3, 0.06, 0.14, { v: quiet });
          break;
        case 'tier':
          this.drum({ v: quiet });
          this.drum({ v: quiet, at: this.ctx!.currentTime + 0.18 });
          break;
      }
  }
}
export const audio = new AudioEngine();
