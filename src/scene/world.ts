import * as THREE from 'three';
import { loadGlb } from './assets';
import { asset } from '@/url';
import { RIVER, riverGlsl } from '@/village/map';
import { Land, paintGround } from './land';
import { Life } from './life';
import { Eye, type Quality, Tiles, TIERS } from './lod';
import { Noise, NOISE_GLSL } from './noise';

export type { Quality } from './lod';
const C = (h: string) => new THREE.Color(h);
const DAY = {
  sun: C('#ffe3b0'),
  sunI: 3.5,
  sky: C('#cfe4ff'),
  gnd: C('#d99a68'),
  hemi: 1.15,
  env: 0.42,
  top: C('#2a73cf'),
  mid: C('#7fc0f2'),
  low: C('#e6eef0'),
  fog: C('#d6e6e6'),
  expo: 0.92,
  amb: 0,
};
const NIGHT = {
  sun: C('#9db4ff'),
  sunI: 1.25,
  sky: C('#4a63a8'),
  gnd: C('#3a2c3c'),
  hemi: 1.15,
  env: 0.3,
  top: C('#0a1230'),
  mid: C('#1b2a58'),
  low: C('#3e3a66'),
  fog: C('#1c2547'),
  expo: 1.12,
  amb: 1,
};

/** without reflections the soft light from above has to do their work */
const BARE = 1.75;

/** The reusable courtyard: one shadow-casting light, baked occlusion, shared wind. */
export class World {
  readonly group = new THREE.Group();
  /** the whole map. During a match it slides so that the game's own place is at the middle. */ readonly land = new THREE.Group();
  readonly map: Land;
  private life!: Life;
  readonly sun = new THREE.DirectionalLight();
  readonly hemi = new THREE.HemisphereLight();
  readonly wind = new THREE.Vector2(0.55, 0.1);
  private stallLights: THREE.PointLight[] = [];
  private sky!: THREE.ShaderMaterial;
  private uniforms = {
    uTime: { value: 0 },
    uWind: { value: new THREE.Vector2(0.55, 0.1) },
    uNight: { value: 0 },
    uShift: { value: new THREE.Vector2() },
    uNoise: { value: null as THREE.Texture | null },
  };
  private lanternMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.7,
    emissive: C('#ffffff'),
    emissiveIntensity: 0,
  });
  private night = 0;
  private nightTarget = 0;
  private env: THREE.Texture[] = [];
  private disposables: { dispose(): void }[] = [];
  private dust!: THREE.InstancedMesh;
  private dustP: { p: THREE.Vector3; v: THREE.Vector3; t: number; d: number; s: number }[] = [];
  private dustI = 0;
  private confetti!: THREE.InstancedMesh;
  private confP: { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Vector3; t: number }[] = [];
  private foliage: { mesh: THREE.InstancedMesh; n: number; x: number; z: number; r: number }[] = [];
  private leafFull: THREE.BufferGeometry | null = null;
  private leafLight: THREE.BufferGeometry | null = null;
  private leafMat: THREE.MeshStandardMaterial | null = null;
  private tiles = new Tiles();
  readonly eye = new Eye();
  private noise = new Noise();
  private radius = 9.5;
  private detailed: Promise<void> | null = null;
  private frames = 0;
  private frontLoad: Promise<void> | null = null;
  private m4 = new THREE.Matrix4();
  private o3 = new THREE.Object3D();
  reduced = false;

  constructor(
    private scene: THREE.Scene,
    private renderer: THREE.WebGLRenderer,
    private quality: Quality,
  ) {
    scene.add(this.group);
    this.group.add(this.land);
    this.map = new Land(this);
    this.noise.draw(renderer);
    this.uniforms.uNoise.value = this.noise.texture;
    renderer.shadowMap.autoUpdate = false;
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.022;
    this.group.add(this.sun, this.sun.target, this.hemi);
    this.focusShadow(0, 0, 9.5);
    this.buildSky();
    this.buildGround();
    this.buildPennants();
    this.buildParticles();
    this.buildEnv();
    this.applyNight(0);
    this.setQuality(quality);
  }
  async load() {
    this.land.add(this.tiles.group);
    await Promise.all([this.half('courtyard', 'foliage'), this.map.load()]);
    this.loaded = true;
    this.setQuality(this.quality);
  }
  private loaded = false;
  /** Fetch the detailed models once the game is already running, on devices that will use them. */
  private detail() {
    return (this.detailed ??= (async () => {
      await this.map.detail();
      for (const f of ['courtyard', ...(this.frontLoad ? ['village'] : [])]) await this.close(f);
    })().catch((e) => {
      this.detailed = null;
      console.error(e);
    }));
  }
  private async close(file: string) {
    this.dress((await loadGlb(file)).scene, 'near');
  }
  /** Bring a point of the map to the middle of the scene. */
  stand(x: number, z: number) {
    this.land.position.set(-x, 0, -z);
    this.uniforms.uShift.value.set(x, z);
    this.lamps(0, 0);
  }
  /** The rest of the village arrives the first time someone walks around. */
  village() {
    return (this.frontLoad ??= this.half('village', 'village-foliage')
      .then(() => {
        if (this.detailed) void this.detailed.then(() => this.close('village')).catch((e) => console.error(e));
      })
      .catch((e) => {
        this.frontLoad = null;
        throw e;
      }));
  }
  private async half(model: string, leaves: string) {
    const [g, fj] = await Promise.all([
      loadGlb(`${model}-far`),
      fetch(asset(`/models/${leaves}.json`)).then((r) => {
        if (!r.ok) throw new Error(`${leaves} ${r.status}`);
        return r.json() as Promise<{ stride: number; clusters: number[] }>;
      }),
    ]);
    this.dress(g.scene, 'light');
    this.buildFoliage(fj.clusters, this.land);
  }
  private dress(o: THREE.Group, kind: 'near' | 'light') {
    o.updateMatrixWorld(true);
    o.traverse((n) => {
      const m = n as THREE.Mesh;
      if (!m.isMesh) return;
      let mat: THREE.Material = this.surface(m.name === 'leaves' ? 'leaves' : 'near');
      if (m.name === 'lantern') mat = this.lanternMat;
      else if (m.name === 'stallcloth') {
        mat = m.material as THREE.MeshStandardMaterial;
        const map = (mat as THREE.MeshStandardMaterial).map;
        if (map) {
          map.wrapS = map.wrapT = THREE.RepeatWrapping;
          map.anisotropy = 4;
        }
      }
      this.tiles.add(m, mat, kind, m.name !== 'lantern');
    });
  }
  private surfaces = new Map<string, THREE.MeshStandardMaterial>();
  /** The painted surfaces everything in the village is made of. */
  surface(kind: 'near' | 'leaves' | 'glow', instanced = false): THREE.MeshStandardMaterial {
    if (kind === 'glow') return this.lanternMat;
    const key = `${kind}${instanced ? '-i' : ''}`,
      had = this.surfaces.get(key);
    if (had) return had;
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      side: kind === 'leaves' ? THREE.DoubleSide : THREE.FrontSide,
    });
    mat.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `diffuseColor.rgb *= vColor.rgb; ${kind === 'near' ? 'float lm = dot(diffuseColor.rgb, vec3(.3,.6,.1)); diffuseColor.rgb = mix(diffuseColor.rgb * vec3(2.5,2.1,1.9) + vec3(.012,.005,.002), diffuseColor.rgb, smoothstep(.015, .13, lm));' : ''}`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vColor.a;');
      if (kind !== 'leaves') return;
      if (!instanced) this.sway(s, 0.05);
      else {
        Object.assign(s.uniforms, this.uniforms);
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec2 uWind;')
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
{ vec2 o = instanceMatrix[3].xz + position.xz * .4; float k = smoothstep(.1, 7., position.y) + .18 * smoothstep(.1, .6, position.y); float s1 = sin(uTime*1.5 + o.x*.9 + o.y*.7) + .5*sin(uTime*3.3 + o.x*2.3 + position.y*1.4); transformed.x += s1 * .07 * k * (.4+length(uWind)); transformed.y += s1 * .03 * k; }`,
          );
      }
    };
    mat.customProgramCacheKey = () => `w-${key}`;
    this.surfaces.set(key, mat);
    this.disposables.push(mat);
    return mat;
  }
  private sway(s: { uniforms: Record<string, unknown>; vertexShader: string }, amp: number, instanced = false) {
    Object.assign(s.uniforms, this.uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec2 uWind;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n{ vec3 wp = ${instanced ? '(instanceMatrix * vec4(position,1.)).xyz' : 'position'}; float k = ${instanced ? 'length(position) * 1.6' : 'smoothstep(.5, 6., wp.y)'}; float s1 = sin(uTime*1.7 + wp.x*.9 + wp.z*.7) + .5*sin(uTime*3.9 + wp.x*2.3 + wp.y*2.1); transformed.x += s1 * ${amp.toFixed(3)} * k * (.4+length(uWind)); transformed.y += s1 * ${(amp * 0.5).toFixed(3)} * k; }`,
      );
  }

  private buildSky() {
    this.sky = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { ...this.uniforms, top: { value: C('#000') }, mid: { value: C('#000') }, low: { value: C('#000') } },
      vertexShader:
        'varying vec3 d; void main(){ d = normalize(position); vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position,1.); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 d; uniform vec3 top,mid,low; uniform float uTime,uNight; ${NOISE_GLSL}
      void main(){ vec3 n=normalize(d); float h=max(n.y,0.); vec3 c=mix(low,mid,smoothstep(0.,.17,h)); c=mix(c,top,smoothstep(.12,.72,h)); vec2 u=n.xz/(n.y+.22)*1.15+vec2(uTime*.004,0.); float f=fbm(u*1.25+3.3); float cl=smoothstep(.5,.78,f)*smoothstep(.02,.16,n.y); vec3 cc=mix(vec3(1.,.985,.95)*mix(.86,1.08,smoothstep(.5,.9,fbm(u*1.25+vec2(3.2,3.42)))),vec3(.17,.2,.36),uNight); c=mix(c,cc,cl*.85); vec3 sd=normalize(vec3(-6.2,7.4,5.6)); float su=max(dot(n,sd),0.); c+=(1.-uNight)*(pow(su,7.)*vec3(.2,.13,.05)+pow(su,90.)*vec3(.5,.36,.16)+smoothstep(.9988,.9994,su)*vec3(1.1,.95,.7)); if (uNight > 0.) { float st=step(.9975,h21(floor(n.xz/(n.y+.35)*190.))); c+=uNight*st*(1.-cl)*smoothstep(.06,.3,n.y)*.9; vec3 m=normalize(vec3(.42,.5,-.76)); float md=dot(n,m); c+=uNight*(smoothstep(.9986,.9991,md)*vec3(1.,.95,.8)+pow(max(md,0.),90.)*vec3(.16,.17,.26)); } gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), this.sky);
    m.frustumCulled = false;
    m.renderOrder = 20; // last, so only the sky you can see is painted
    this.group.add(m);
    this.scene.fog = new THREE.Fog('#dfe8e2', 48, 165);
    this.disposables.push(m.geometry, this.sky);
  }
  private buildGround() {
    const ao = new THREE.TextureLoader().load(asset('/models/ground-ao.webp'));
    ao.colorSpace = THREE.NoColorSpace;
    const [earth, shade] = paintGround(),
      mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms, { uAo: { value: ao }, uEarth: { value: earth }, uShade: { value: shade } });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vW; uniform vec2 uShift;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position,1.)).xz + uShift;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec2 vW; uniform sampler2D uAo, uEarth, uShade; uniform float uTime, uNight; float wet = 0.; ${NOISE_GLSL}`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .1, wet);')
        .replace(
          '#include <normal_fragment_maps>',
          `if (wet > 0.) { vec2 q = vW * 1.6; float t = uTime * .7; vec2 d = vec2(blob(q + vec2(t, t*.3)) - blob(q + vec2(t + .6, t*.3)), blob(q*1.3 + vec2(-t*.6, t)) - blob(q*1.3 + vec2(-t*.6, t + .6))); normal = normalize(normal + (viewMatrix * vec4(d.x * .34, 0., d.y * .34, 0.)).xyz * wet); }`,
        )
        .replace(
          '#include <color_fragment>',
          `
        vec2 mu = vec2(vW.x, -vW.y) / 200. + .5; vec4 em = texture2D(uEarth, mu); vec4 sh = texture2D(uShade, mu);
        float g1 = fbm(vW * .9), g2 = blob(vW * 9.), g3 = grain(vW * 42.); vec3 mid = texture2D(uNoise, vW * 1.7 / 32.).rgb, big = texture2D(uNoise, (vW * .13 + 31.) / 32.).rgb; float e = fbm(vW * .55);
        float r = length(vW * vec2(.86, 1.05) - vec2(0., .6)); float clay = max(1. - smoothstep(9.4, 11.4, r + e * 2.6), smoothstep(.34, .62, em.r + (g1 - .47) * .5)); float sand = smoothstep(.34, .6, em.g + (mid.r - .47) * .5); float stub = smoothstep(.34, .6, em.b + (e - .47) * .5);
        vec3 dirt = mix(vec3(.46,.165,.066), vec3(.64,.28,.13), g1); dirt = mix(dirt, vec3(.56,.245,.118), .5); dirt *= .9 + .16 * g2 + .09 * (g3 - .5); dirt *= 1. - smoothstep(.62, .7, mid.g) * .1; float peb = step(.994, h21(floor(vW * 34.))) * smoothstep(0.,40., 60. - r*3.); dirt = mix(dirt, dirt * 1.3 + .03, peb * .35);
        vec3 grass = mix(vec3(.145,.235,.04), vec3(.34,.38,.085), mid.r); grass = mix(grass, vec3(.42,.4,.11), smoothstep(.55, .8, big.r) * .55); grass *= (.78 + .26 * g2 + .16 * g3);
        vec3 straw = mix(vec3(.55,.42,.14), vec3(.74,.6,.25), mid.r); straw *= .86 + .2 * smoothstep(-.2, .9, sin(vW.y * 7.5 + mid.g * 2.)) + .1 * (g3 - .5); grass = mix(grass, straw, stub);
        vec3 beach = mix(vec3(.52,.37,.2), vec3(.66,.5,.3), g1) * (.92 + .1 * g2 + .08 * (g3 - .5)); beach = mix(beach, beach * 1.25, peb * .5);
        diffuseColor.rgb = mix(mix(grass, beach, sand), dirt, clay);
        float bank = ${RIVER.half.toFixed(1)} - abs(vW.y - ${riverGlsl('vW.x')}) + (e - .5) * 1.9; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34,.22,.11), smoothstep(-1.3, -.2, bank)); wet = smoothstep(-.06, .1, bank);
        vec3 deep = mix(vec3(.17,.25,.15), vec3(.035,.13,.13), smoothstep(0., 2.3, bank)); deep = mix(deep, deep * .35 + vec3(.0,.01,.03), uNight); float foam = smoothstep(.16, .0, abs(bank - .12 - .07 * sin(uTime * 1.1 + vW.x * .7))) * .35; diffuseColor.rgb = mix(diffuseColor.rgb, deep + foam, wet); diffuseColor.rgb *= 1. - sh.r * .62 * (1. - wet);
        float a = texture2D(uAo, vec2(vW.x, -vW.y) / 30. + .5).r; vec2 ed = smoothstep(vec2(15.), vec2(13.), abs(vW)); diffuseColor.rgb *= mix(1., a, ed.x * ed.y);`,
        );
    };
    const g = new THREE.Mesh(new THREE.PlaneGeometry(420, 420).rotateX(-Math.PI / 2), mat);
    g.receiveShadow = true;
    g.renderOrder = 10; // after everything that stands on it, so hidden ground costs nothing
    this.land.add(g);
    this.disposables.push(g.geometry, mat, ao, earth, shade);
    this.life = new Life(this.uniforms, earth, shade);
    this.group.add(this.life.root);
  }
  /** One tuft of leaves: curled ones to look at closely, and flat ones, fewer and bigger, for everywhere else. */
  private tuft(light: boolean) {
    const pos: number[] = [],
      nor: number[] = [],
      col: number[] = [],
      idx: number[] = [];
    let s = 7;
    const r = () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    const many = light ? 6 : 8,
      big = light ? 1.28 : 1;
    for (let i = 0; i < many; i++) {
      const a = (i / many) * 6.283 + r(),
        el = -0.5 + r() * 1.3,
        d = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)),
        side = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0.01)).normalize(),
        L = (0.34 + r() * 0.14) * big,
        w = (0.06 + r() * 0.018) * big * (light ? 1.15 : 1),
        b = pos.length / 3,
        sh = 0.85 + r() * 0.3;
      const pt = (t: number, u: number) =>
        d
          .clone()
          .multiplyScalar(0.05 + t * L)
          .addScaledVector(side, u * w * Math.sin(Math.PI * Math.min(0.97, 0.1 + t * 0.9)))
          .add(new THREE.Vector3(0, -t * t * 0.15 + Math.abs(u) * 0.014, 0));
      const n = new THREE.Vector3().crossVectors(side, d).normalize();
      if (n.y < 0) n.negate();
      n.add(d.clone().multiplyScalar(0.5)).normalize();
      const put = (p: THREE.Vector3, k: number) => {
        pos.push(p.x, p.y, p.z);
        nor.push(n.x, n.y, n.z);
        col.push(k, k, k);
      };
      if (light) {
        put(pt(0, 0), sh);
        put(pt(0.5, -1), sh * 0.96);
        put(pt(0.5, 1), sh * 0.96);
        put(pt(1, 0), sh * 1.1);
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        continue;
      }
      for (const t of [0, 0.5, 1]) for (const u of [-1, 0, 1]) put(pt(t, t === 1 ? 0 : u), sh * (u === 0 ? 1.14 : 0.94));
      for (let t = 0; t < 2; t++)
        for (let u = 0; u < 2; u++) {
          const q = b + t * 3 + u;
          idx.push(q, q + 1, q + 3);
          if (t === 0) idx.push(q + 1, q + 4, q + 3); // the tip is a point, so its second triangle has no area
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    this.disposables.push(g);
    return g;
  }
  private leafMaterial() {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.55 });
    mat.onBeforeCompile = (sh) => {
      this.sway(sh, 0.07, true);
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <opaque_fragment>',
          'outgoingLight += diffuseColor.rgb * vec3(.5,.75,.12) * (1. - uNight) * .22;\n#include <opaque_fragment>',
        )
        .replace('#include <common>', '#include <common>\nuniform float uNight;');
    };
    this.disposables.push(mat);
    return mat;
  }
  buildFoliage(data: number[], into: THREE.Group) {
    this.leafFull ??= this.tuft(false);
    this.leafLight ??= this.tuft(true);
    this.leafMat ??= this.leafMaterial();
    // in squares, so leaves behind you are skipped and far ones are drawn lightly
    const cells = new Map<string, number[]>();
    for (let j = 0; j < data.length / 6; j++) {
      const k = `${Math.round(data[j * 6] / 9)},${Math.round(data[j * 6 + 2] / 9)}`,
        c = cells.get(k);
      if (c) c.push(j);
      else cells.set(k, [j]);
    }
    const c = new THREE.Color(),
      gr = C('#4d8f2b'),
      yl = C('#9cba3e');
    for (const cell of cells.values()) {
      const n = cell.length,
        im = new THREE.InstancedMesh(this.leafFull, this.leafMat, n),
        // shuffled so lower qualities thin evenly
        order = cell.map((j) => [(j * 7919) % 10007, j]).sort((a, b) => a[0] - b[0]);
      order.forEach(([, j], i) => {
        const o = j * 6;
        this.o3.position.set(data[o], data[o + 1], data[o + 2]);
        this.o3.rotation.set((j % 5) * 0.16 - 0.3, data[o + 3], (j % 7) * 0.12 - 0.36);
        this.o3.scale.setScalar(data[o + 4] * 1.32);
        this.o3.updateMatrix();
        im.setMatrixAt(i, this.o3.matrix);
        c.copy(gr)
          .lerp(yl, ((j * 37) % 100) / 190)
          .multiplyScalar(data[o + 5]);
        im.setColorAt(i, c);
      });
      im.receiveShadow = true;
      im.computeBoundingSphere();
      const ball = im.boundingSphere!;
      this.foliage.push({ mesh: im, n, x: ball.center.x, z: ball.center.z, r: ball.radius });
      into.add(im);
    }
  }
  private buildPennants() {
    const ropes: [THREE.Vector3, THREE.Vector3, number][] = [
      [v(-7.3, 4.75, -2.3), v(7.3, 4.75, -2.3), 0.62],
      [v(-7.3, 4.75, -2.3), v(-13.1, 5.3, 0.6), 0.5],
      [v(7.3, 4.75, -2.3), v(12.4, 5.2, 1.5), 0.5],
      [v(-7.3, 4.75, -2.3), v(-8.4, 4.9, -5.1), 0.25],
    ];
    const pos: number[] = [],
      col: number[] = [],
      ph: number[] = [],
      line: number[] = [];
    const cols = ['#d23f38', '#f0bb3c', '#3f9a5d', '#2f74c0', '#dd5f92'].map(C);
    let k = 0;
    for (const [a, b, sag] of ropes) {
      const L = a.distanceTo(b),
        n = Math.floor(L / 0.52),
        at = (t: number) =>
          a
            .clone()
            .lerp(b, t)
            .add(v(0, -Math.sin(t * Math.PI) * sag, 0));
      const dir = b.clone().sub(a).normalize();
      for (let i = 0; i < 24; i++) {
        const p = at(i / 24),
          q = at((i + 1) / 24);
        line.push(p.x, p.y, p.z, q.x, q.y, q.z);
      }
      for (let i = 1; i < n; i++) {
        const p = at(i / n),
          c = cols[k++ % 5];
        for (let s = 0; s < 3; s++) {
          const y0 = -s * 0.13,
            y1 = -(s + 1) * 0.13,
            w0 = 0.15 * (1 - s / 3),
            w1 = 0.15 * (1 - (s + 1) / 3);
          const q = (u: number, y: number) => {
            pos.push(p.x + dir.x * u, p.y + y, p.z + dir.z * u);
            col.push(c.r, c.g, c.b);
            ph.push(-y, i * 1.3 + k);
          };
          q(-w0, y0);
          q(-w1, y1);
          q(w0, y0);
          q(w0, y0);
          q(-w1, y1);
          q(w1, y1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('ph', new THREE.Float32BufferAttribute(ph, 2));
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 ph; uniform float uTime; uniform vec2 uWind;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n{ float w = length(uWind); float f = ph.x * (1. + .3*sin(uTime*5.3 + ph.y)); transformed.x += uWind.x * f * 1.15 + sin(uTime*7. + ph.y + ph.x*9.) * ph.x * .13; transformed.z += uWind.y * f * 1.15 + cos(uTime*6.1 + ph.y*1.7 + ph.x*8.) * ph.x * (.1 + .3*w); transformed.y += ph.x * min(.75, w*w*.62); }',
        );
    };
    const f = new THREE.Mesh(g, m);
    f.frustumCulled = false;
    f.castShadow = false;
    this.land.add(f);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(line, 3));
    const lm = new THREE.LineBasicMaterial({ color: '#7a6650' });
    this.land.add(new THREE.LineSegments(lg, lm));
    const pg = new THREE.CylinderGeometry(0.035, 0.055, 4.85, 8),
      pm = new THREE.MeshStandardMaterial({ color: '#a9854a', roughness: 0.85 });
    for (const x of [-7.3, 7.3]) {
      const p = new THREE.Mesh(pg, pm);
      p.position.set(x, 2.42, -2.3);
      p.castShadow = true;
      this.land.add(p);
    }
    this.disposables.push(g, m, lg, lm, pg, pm);
  }
  private buildParticles() {
    const dg = new THREE.IcosahedronGeometry(0.06, 1),
      dm = new THREE.MeshStandardMaterial({
        color: '#d79a6c',
        transparent: true,
        opacity: 0.34,
        roughness: 1,
        depthWrite: false,
      });
    this.dust = new THREE.InstancedMesh(dg, dm, 90);
    const cg = new THREE.PlaneGeometry(0.075, 0.05),
      cm = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 });
    this.confetti = new THREE.InstancedMesh(cg, cm, 90);
    const cols = ['#c83e37', '#f5ece0', '#1f3a5f', '#c49a3a', '#c83e37'].map(C);
    for (let i = 0; i < 90; i++) {
      this.dustP.push({ p: v(0, -5, 0), v: v(0, 0, 0), t: 9, d: 1, s: 1 });
      this.confP.push({ p: v(0, -5, 0), v: v(0, 0, 0), r: v(0, 0, 0), t: 99 });
      this.confetti.setColorAt(i, cols[i % 5]);
      this.dust.setMatrixAt(i, this.m4.makeTranslation(0, -5, 0));
      this.confetti.setMatrixAt(i, this.m4);
    }
    this.dust.frustumCulled = this.confetti.frustumCulled = false;
    this.group.add(this.dust, this.confetti);
    this.disposables.push(dg, dm, cg, cm);
  }
  puff(x: number, z: number, n = 5, power = 1, y = 0.03) {
    if (this.reduced) n = Math.min(n, 2);
    for (let i = 0; i < n; i++) {
      const d = this.dustP[this.dustI++ % 90],
        a = Math.random() * 6.28;
      d.p.set(x + Math.cos(a) * 0.05, y, z + Math.sin(a) * 0.05);
      d.v.set(
        Math.cos(a) * 0.5 * power * Math.random() + this.wind.x * 0.3,
        0.25 + Math.random() * 0.4 * power,
        Math.sin(a) * 0.5 * power * Math.random(),
      );
      d.t = 0;
      d.d = 0.45 + Math.random() * 0.4;
      d.s = (0.5 + Math.random() * 0.8) * Math.min(1.5, 0.6 + power * 0.4);
    }
  }
  celebrate(x: number, y: number, z: number) {
    if (this.reduced) return;
    for (const c of this.confP) {
      c.p.set(x + (Math.random() - 0.5) * 0.6, y, z + (Math.random() - 0.5) * 0.4);
      c.v.set((Math.random() - 0.5) * 3.2, 2.2 + Math.random() * 2.8, (Math.random() - 0.5) * 2.4);
      c.r.set(Math.random() * 9, Math.random() * 9, Math.random() * 9);
      c.t = 0;
    }
  }
  focusShadow(x: number, z: number, radius: number) {
    this.radius = radius;
    const s = this.sun,
      c = s.shadow.camera,
      texel = (radius * 2) / s.shadow.mapSize.x;
    // whole texels only, so edges do not shimmer while the focus follows a walker
    x = Math.round(x / texel / 8) * texel * 8;
    z = Math.round(z / texel / 8) * texel * 8;
    s.target.position.set(x, 0, z);
    s.position.set(x - 6.2, 10.5, z + 5.6);
    c.left = c.bottom = -radius;
    c.right = c.top = radius;
    c.near = 1;
    c.far = 34;
    c.updateProjectionMatrix();
    s.target.updateMatrixWorld();
  }
  private buildEnv() {
    const pm = new THREE.PMREMGenerator(this.renderer);
    for (const n of [0, 1]) {
      const s = new THREE.Scene(),
        P = n ? NIGHT : DAY;
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(20, 24, 16),
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          uniforms: { a: { value: P.top }, b: { value: P.low }, c: { value: P.gnd } },
          vertexShader:
            'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
          fragmentShader:
            'varying vec3 d; uniform vec3 a,b,c; void main(){ vec3 n=normalize(d); vec3 k=mix(b*1.25,a,smoothstep(0.,.8,n.y)); k=mix(k,c*.62,smoothstep(.05,-.25,n.y)); k+=pow(max(dot(n,normalize(vec3(-.5,.75,.45))),0.),24.)*vec3(3.2,2.7,1.9); gl_FragColor=vec4(k,1.); }',
        }),
      );
      s.add(m);
      this.env[n] = pm.fromScene(s, 0.03).texture;
      m.geometry.dispose();
      m.material.dispose();
    }
    pm.dispose();
  }
  setNight(on: boolean, instant = false) {
    this.nightTarget = on ? 1 : 0;
    if (instant || this.reduced) {
      this.night = this.nightTarget;
      this.applyNight(this.night);
    }
  }
  private applyNight(k: number) {
    const mixC = (a: THREE.Color, b: THREE.Color, o: THREE.Color) => o.copy(a).lerp(b, k),
      m = THREE.MathUtils.lerp;
    mixC(DAY.sun, NIGHT.sun, this.sun.color);
    this.sun.intensity = m(DAY.sunI, NIGHT.sunI, k);
    mixC(DAY.sky, NIGHT.sky, this.hemi.color);
    mixC(DAY.gnd, NIGHT.gnd, this.hemi.groundColor);
    const env = TIERS[this.quality].env;
    this.hemi.intensity = m(DAY.hemi, NIGHT.hemi, k) * (env ? 1 : BARE);
    for (const n of ['top', 'mid', 'low'] as const) mixC(DAY[n], NIGHT[n], this.sky.uniforms[n].value as THREE.Color);
    mixC(DAY.fog, NIGHT.fog, (this.scene.fog as THREE.Fog).color);
    this.uniforms.uNight.value = k;
    this.renderer.toneMappingExposure = m(DAY.expo, NIGHT.expo, k);
    this.scene.environment = env ? (this.env[k > 0.5 ? 1 : 0] ?? null) : null;
    this.scene.environmentIntensity = m(DAY.env, NIGHT.env, k);
    this.lanternMat.emissiveIntensity = k * 0.75;
    this.lanternMat.emissive.set(k > 0.01 ? '#ffb866' : '#000000');
    if (k > 0.01 && !this.stallLights.length)
      for (const [x, y, z, i] of [
        [7.6, 2.1, -3.0, 26],
        [-5.9, 3.1, -4.3, 22],
        [-7.3, 3.4, 1.6, 15],
        [7.3, 3.4, 3.0, 15],
      ] as const) {
        const l = new THREE.PointLight('#ffa552', 0, 13, 1.7);
        l.position.set(x, y, z);
        Object.assign(l.userData, { i, x, z });
        this.stallLights.push(l);
        this.group.add(l);
      }
    for (const l of this.stallLights) {
      l.intensity = k * (l.userData.i as number);
      l.visible = k > 0.01;
    }
  }
  /** Keep the warm lights round whoever is being watched. */
  lamps(x: number, z: number) {
    for (const l of this.stallLights) l.position.set(l.userData.x + x, l.position.y, l.userData.z + z);
  }
  get tier() {
    return this.quality;
  }
  setQuality(q: Quality) {
    this.quality = q;
    const t = TIERS[q];
    if (this.sun.shadow.mapSize.x !== t.shadow) {
      this.sun.shadow.mapSize.set(t.shadow, t.shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.applyNight(this.night);
    this.life.setQuality(q);
    this.frames = 0;
    if (t.near && this.loaded) void this.detail();
  }
  /** Decide what has to be drawn, once the camera is in its place for this frame. */
  cull(camera: THREE.Camera) {
    const t = TIERS[this.quality],
      e = this.eye;
    e.aim(camera, this.land.position, this.sun.target.position, this.radius);
    this.map.update(e, t);
    this.tiles.update(e, t);
    for (const f of this.foliage) {
      const d = e.from(f.x, f.z) - f.r * 0.7,
        m = f.mesh,
        full = d < t.leaf;
      m.visible = d < t.far;
      if (!m.visible) continue;
      m.geometry = full ? this.leafFull! : this.leafLight!;
      // the list is shuffled, so a tree thins evenly
      m.count = Math.ceil(f.n * t.leaves * (d < 14 ? 1 : d < 34 ? 0.75 : 0.5));
      m.castShadow = t.env && d < 14; // the solid crown underneath still casts one
    }
    if (this.frames++ % t.beat === 0) this.renderer.shadowMap.needsUpdate = true;
  }
  update(dt: number, camera?: THREE.Camera) {
    if (camera) this.life.update(camera, this.night, this.reduced);
    this.uniforms.uTime.value += dt * (this.reduced ? 0.25 : 1);
    this.uniforms.uWind.value.lerp(this.wind, 1 - Math.exp(-2 * dt));
    if (Math.abs(this.night - this.nightTarget) > 0.001) {
      this.night += Math.sign(this.nightTarget - this.night) * Math.min(Math.abs(this.nightTarget - this.night), dt * 1.4);
      this.applyNight(this.night);
    }
    let any = false;
    this.dustP.forEach((d, i) => {
      if (d.t > d.d) return;
      any = true;
      d.t += dt;
      d.v.multiplyScalar(Math.exp(-2.6 * dt));
      d.p.addScaledVector(d.v, dt);
      const k = d.t / d.d,
        s = d.t > d.d ? 0 : d.s * (0.4 + k * 2.2) * (1 - k * k);
      this.o3.position.copy(d.p);
      this.o3.rotation.set(0, 0, 0);
      this.o3.scale.setScalar(Math.max(s, 0.0001));
      this.o3.updateMatrix();
      this.dust.setMatrixAt(i, this.o3.matrix);
    });
    if (any) this.dust.instanceMatrix.needsUpdate = true;
    any = false;
    this.confP.forEach((c, i) => {
      if (c.t > 3.4) return;
      any = true;
      c.t += dt;
      c.v.x += (this.wind.x * 0.8 - c.v.x * 1.6) * dt;
      c.v.z -= c.v.z * 1.6 * dt;
      c.v.y = Math.max(c.v.y - 6.5 * dt, -1.15);
      c.p.addScaledVector(c.v, dt);
      if (c.p.y < 0.02) {
        c.p.y = 0.02;
        c.v.set(0, 0, 0);
      }
      this.o3.position.copy(c.p);
      this.o3.rotation.set(c.r.x + c.t * 6, c.r.y + c.t * 4, c.r.z);
      this.o3.scale.setScalar(c.t > 3.4 ? 0.0001 : Math.min(1, (3.4 - c.t) * 2));
      this.o3.updateMatrix();
      this.confetti.setMatrixAt(i, this.o3.matrix);
    });
    if (any) this.confetti.instanceMatrix.needsUpdate = true;
  }
  /** After a lost context comes back, the baked environment has to be drawn again. */
  restore() {
    this.noise.draw(this.renderer);
    this.env.forEach((t) => t.dispose());
    this.env = [];
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.buildEnv();
    this.applyNight(this.night);
  }
  dispose() {
    this.map.dispose();
    this.tiles.group.traverse((n) => (n as THREE.Mesh).geometry?.dispose());
    this.foliage.forEach((f) => f.mesh.dispose());
    this.noise.target.dispose();
    this.life.dispose();
    this.disposables.forEach((d) => d.dispose());
    this.env.forEach((t) => t.dispose());
    this.lanternMat.dispose();
    this.sun.shadow.map?.dispose();
    this.group.removeFromParent();
  }
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
