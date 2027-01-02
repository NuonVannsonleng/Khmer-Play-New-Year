import * as THREE from 'three';
import { RIVER } from '@/village/map';
import { type Quality, TIERS } from './lod';

type Uniforms = Record<string, { value: unknown }>;
const TILE = 34,
  HASH = 'float lh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}';
const mulberry = (a: number) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/**
 * The small living things: grass that bends in the wind, birds overhead, butterflies by day and fireflies by night.
 * Everything is placed on the graphics card around wherever you are looking, so the whole map has it for one draw call each.
 */
export class Life {
  readonly root = new THREE.Group();
  private own: { dispose(): void }[] = [];
  private grass: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private birds: THREE.Mesh;
  private flies: THREE.Mesh;
  private glow: THREE.Points;
  private focus = { value: new THREE.Vector2() };
  private look = new THREE.Vector3();
  constructor(
    private uniforms: Uniforms,
    earth: THREE.Texture,
    shade: THREE.Texture,
  ) {
    this.uniforms = { ...uniforms, uFocus: this.focus, uEarthG: { value: earth }, uShadeG: { value: shade } };
    this.grass = this.tufts();
    this.birds = this.wings(9, 'bird');
    this.flies = this.wings(14, 'fly');
    this.glow = this.fireflies();
    this.root.add(this.grass, this.birds, this.flies, this.glow);
    this.root.children.forEach((c) => (c.frustumCulled = false));
  }
  private tufts() {
    const r = mulberry(11),
      pos: number[] = [],
      nor: number[] = [],
      tip: number[] = [],
      idx: number[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.283 + r() * 0.7,
        h = 0.15 + r() * 0.13,
        lean = 0.04 + r() * 0.09,
        w = 0.013 + r() * 0.007,
        cx = Math.cos(a) * 0.05 * r(),
        cz = Math.sin(a) * 0.05 * r(),
        sx = -Math.sin(a) * w,
        sz = Math.cos(a) * w,
        b = pos.length / 3;
      for (const [t, u] of [
        [0, -1],
        [0, 1],
        [0.55, -0.8],
        [0.55, 0.8],
        [1, 0],
      ]) {
        const out = lean * t * t;
        pos.push(cx + Math.cos(a) * out + sx * u, h * t, cz + Math.sin(a) * out + sz * u);
        nor.push(Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3);
        tip.push(t);
      }
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4);
    }
    const N = 5200,
      off = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) off.set([r() * TILE, r() * TILE, r() * 6.283, 0.65 + r() * 0.75], i * 4);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1));
    g.setAttribute('off', new THREE.InstancedBufferAttribute(off, 4));
    g.setIndex(idx);
    g.instanceCount = N;
    const m = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute float tip; attribute vec4 off; varying float vTip; varying float vTint; uniform float uTime; uniform vec2 uWind, uShift, uFocus; uniform sampler2D uEarthG, uShadeG; ${HASH}`,
        )
        .replace(
          '#include <begin_vertex>',
          `vec2 mc = uFocus + uShift; vec2 rel = mod(off.xy - mc, ${TILE.toFixed(1)}) - ${(TILE / 2).toFixed(1)}; vec2 mp = mc + rel;
vec2 uvm = vec2(mp.x, -mp.y) / 200. + .5; vec4 em = texture2D(uEarthG, uvm); float keep = off.w;
keep *= 1. - smoothstep(${(TILE / 2 - 6).toFixed(1)}, ${(TILE / 2 - 0.5).toFixed(1)}, length(rel));
keep *= 1. - smoothstep(.1, .34, max(em.r, max(em.g, em.b)));
keep *= smoothstep(11.6, 13.2, length(mp * vec2(.86, 1.05) - vec2(0., .6)));
keep *= 1. - smoothstep(.2, .42, texture2D(uShadeG, uvm).r);
keep *= max(step(mp.y, ${(RIVER.z0 - 1.4).toFixed(1)}), step(${(RIVER.z1 + 1.4).toFixed(1)}, mp.y));
float cs = cos(off.z), sn = sin(off.z); vec3 transformed = vec3(position.x * cs + position.z * sn, position.y, -position.x * sn + position.z * cs) * keep;
float gust = sin(uTime * 1.9 + mp.x * .55 + mp.y * .4) + .5 * sin(uTime * 4.1 + mp.x * 1.7 + off.z);
transformed.xz += (uWind * .5 + vec2(.05)) * gust * tip * tip * .16 * keep; transformed.xz += mp - uShift;
vTip = tip; vTint = lh(floor(off.xy * 3.));`,
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vTip; varying float vTint;')
        // both faces of a blade are lit as if they look up, or half the grass turns brown
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace(
          '#include <color_fragment>',
          'diffuseColor.rgb = mix(vec3(.17,.26,.045), mix(vec3(.3,.45,.08), vec3(.5,.52,.14), vTint * vTint), vTip * .9);',
        );
    };
    m.customProgramCacheKey = () => 'grass';
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    this.own.push(g, m);
    return mesh;
  }
  /** One shape for birds and butterflies: a body line with a pair of beating wings. */
  private wings(n: number, kind: 'bird' | 'fly') {
    const r = mulberry(kind === 'bird' ? 5 : 23),
      bird = kind === 'bird',
      shape = bird
        ? [0, 0, 0.16, 0.5, 0, -0.02, 0, 0, -0.1, 0.5, 0, -0.02, 1, 0, -0.16, 0.42, 0, -0.1]
        : [0, 0, 0.05, 0.1, 0, 0.1, 0, 0, -0.03, 0.1, 0, 0.1, 0.085, 0, -0.07, 0, 0, -0.03],
      pos: number[] = [];
    for (const side of [1, -1]) for (let i = 0; i < 18; i += 3) pos.push(shape[i] * side, shape[i + 1], shape[i + 2]);
    if (bird) pos.push(0.05, 0, 0.1, -0.05, 0, 0.1, 0, 0, -0.36);
    const g = new THREE.InstancedBufferGeometry(),
      seed = new Float32Array(n * 4),
      tint = new Float32Array(n * 3),
      cols = ['#f4c64a', '#e9734f', '#f6f0e2', '#6fa8dc', '#e88bb0'].map((c) => new THREE.Color(c));
    for (let i = 0; i < n; i++) {
      seed.set([r(), r(), r(), r()], i * 4);
      (bird ? new THREE.Color('#4a4f5c') : cols[i % cols.length]).toArray(tint, i * 3);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
    g.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3));
    g.instanceCount = n;
    const path = bird
      ? // a loose flock on a wide, slow circle
        `float a = uTime * .085 + seed.x * .22; float rad = 46. + seed.y * 9.; vec3 c = vec3(cos(a) * rad, 17. + seed.z * 5. + sin(uTime * .4 + seed.w * 6.) * .7, sin(a) * rad - 14.); float yaw = -a + 3.1416; float beat = sin(uTime * (6.5 + seed.w * 2.) + seed.x * 9.) * (.35 + .3 * sin(uTime * .5 + seed.y * 6.)); float size = 1.05;`
      : `vec2 cell = floor((uFocus + uShift) / 18. + seed.xy); vec2 home = (cell + 1. - seed.xy) * 18. - 9. - uShift; float t = uTime * (.35 + seed.z * .25) + seed.w * 40.; vec3 c = vec3(home.x + sin(t) * 2.1 + sin(t * 2.7) * .6, .75 + seed.z * .7 + sin(t * 3.1) * .28, home.y + cos(t * .8) * 2.1 + sin(t * 3.3) * .4); float yaw = t * .9 + sin(t * 2.) * .7; float beat = sin(uTime * 17. + seed.x * 9.) * 1.05 + .25; vec2 gm = c.xz + uShift; vec4 ge = texture2D(uEarthG, vec2(gm.x, -gm.y) / 200. + .5); float size = .55 * (1. - uNight) * (1. - smoothstep(.1, .5, max(ge.r, max(ge.g, ge.b)))) * smoothstep(12., 14., length(gm));`;
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      fog: false,
      uniforms: this.uniforms as Record<string, THREE.IUniform>,
      vertexShader: `attribute vec4 seed; attribute vec3 tint; varying vec3 vC; uniform float uTime, uNight; uniform vec2 uShift, uFocus; uniform sampler2D uEarthG;
void main(){ ${path} vec3 p = position; float s = sin(beat), k = cos(beat); p = vec3(p.x * k, abs(p.x) * s + p.y, p.z); float cy = cos(yaw), sy = sin(yaw); p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy) * size; vC = tint * (.82 + .3 * s); gl_Position = projectionMatrix * viewMatrix * vec4(c + p, 1.); }`,
      fragmentShader: `varying vec3 vC; uniform float uNight; void main(){ gl_FragColor = vec4(vC * mix(1., .3, uNight), 1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
    });
    this.own.push(g, m);
    return new THREE.Mesh(g, m);
  }
  private fireflies() {
    const r = mulberry(41),
      n = 70,
      g = new THREE.BufferGeometry(),
      p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) p.set([r() * 30, 0.35 + r() * 1.9, r() * 30], i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.uniforms as Record<string, THREE.IUniform>,
      vertexShader: `varying float vA; uniform float uTime, uNight; uniform vec2 uShift, uFocus;
void main(){ vec2 mc = uFocus + uShift; vec3 p = position; float k = p.x * 3.7 + p.z * 1.9; p.x += sin(uTime * .5 + k) * .8; p.z += cos(uTime * .43 + k * 1.3) * .8; p.y += sin(uTime * .8 + k) * .2; vec2 rel = mod(p.xz - mc, 30.) - 15.; p.xz = uFocus + rel; vA = uNight * pow(max(sin(uTime * 1.3 + k * 2.), 0.), 3.) * (1. - smoothstep(11., 15., length(rel))); vec4 q = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * q; gl_PointSize = clamp(120. / -q.z, 3., 26.); }`,
      fragmentShader:
        'varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = vA * (pow(max(1. - d, 0.), 2.2) + smoothstep(.3, .1, d)); if (a < .004) discard; gl_FragColor = vec4(vec3(.85, 1., .35) * a, a); }',
    });
    this.own.push(g, m);
    return new THREE.Points(g, m);
  }
  setQuality(q: Quality) {
    this.grass.visible = TIERS[q].grass > 0;
    this.grass.geometry.instanceCount = TIERS[q].grass;
    this.flies.visible = q !== 'low';
  }
  update(camera: THREE.Camera, night: number, reduced: boolean) {
    // the grass stands where the camera looks, not where it is
    camera.getWorldDirection(this.look);
    const f = Math.hypot(this.look.x, this.look.z) || 1;
    this.focus.value.set(camera.position.x + (this.look.x / f) * 11, camera.position.z + (this.look.z / f) * 11);
    this.birds.visible = !reduced && night < 0.6;
    this.glow.visible = night > 0.05;
  }
  dispose() {
    this.own.forEach((d) => d.dispose());
    this.root.removeFromParent();
  }
}
