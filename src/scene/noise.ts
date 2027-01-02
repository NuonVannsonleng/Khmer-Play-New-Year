import * as THREE from 'three';

/**
 * Soft noise, drawn once into a small picture that repeats. The ground and the sky used to work this out again for every
 * dot on the screen, which was the single most expensive thing in a frame.
 * Red: cloudy noise, 32 units across. Green: blobs, 64 across. Blue: grain, 256 across.
 */
export class Noise {
  readonly target = new THREE.WebGLRenderTarget(512, 512, {
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    minFilter: THREE.LinearMipmapLinearFilter,
    generateMipmaps: true,
    depthBuffer: false,
    anisotropy: 4,
  });
  get texture() {
    return this.target.texture;
  }
  draw(gl: THREE.WebGLRenderer) {
    const g = new THREE.PlaneGeometry(2, 2),
      m = new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: `varying vec2 u;
float h(vec2 p, float n){ p = mod(p, n); p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p, float w){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i, w), h(i + vec2(1, 0), w), f.x), mix(h(i + vec2(0, 1), w), h(i + vec2(1, 1), w), f.x), f.y); }
void main(){ float s = 0., a = .5, w = 32.; for (int i = 0; i < 4; i++) { s += a * n(u * w + float(i) * 7., w); w *= 2.; a *= .5; } gl_FragColor = vec4(s, n(u * 64., 64.), n(u * 256., 256.), 1.); }`,
      }),
      s = new THREE.Scene(),
      q = new THREE.Mesh(g, m),
      was = gl.getRenderTarget();
    q.frustumCulled = false;
    s.add(q);
    gl.setRenderTarget(this.target);
    gl.render(s, new THREE.OrthographicCamera());
    gl.setRenderTarget(was);
    g.dispose();
    m.dispose();
  }
}
/** Reading it in a shader: fbm like before, and single blobs or grain. */
export const NOISE_GLSL =
  'uniform sampler2D uNoise; float fbm(vec2 p){ return texture2D(uNoise, p / 32.).r; } float blob(vec2 p){ return texture2D(uNoise, p / 64.).g; } float grain(vec2 p){ return texture2D(uNoise, p / 256.).b; } float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }';
