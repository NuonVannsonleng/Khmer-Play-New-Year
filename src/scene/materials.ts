import * as THREE from 'three';

const NOISE = /* glsl */ `
float kpHash(vec3 p){ p = fract(p * 0.3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float kpNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(kpHash(i),kpHash(i+vec3(1,0,0)),f.x),mix(kpHash(i+vec3(0,1,0)),kpHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(kpHash(i+vec3(0,0,1)),kpHash(i+vec3(1,0,1)),f.x),mix(kpHash(i+vec3(0,1,1)),kpHash(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

/**
 * Character surface: one draw call carries skin, hair, cloth and shoes. Vertex-colour alpha holds roughness;
 * cloth gets a woven grain, skin gets a soft warm scatter near the terminator and rim.
 */
export function characterMaterial(opts: { face?: boolean } = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBind;\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        `
        float kpRough = vColor.a;
        float kpCloth = smoothstep(0.84, 0.9, kpRough);
        float kpSkin = smoothstep(0.52, 0.55, kpRough) * (1.0 - smoothstep(0.58, 0.61, kpRough));
        diffuseColor.rgb *= vColor.rgb;
        ${
          opts.face
            ? ''
            : `float kpFar = clamp(fwidth(vBind.y) * 260.0, 0.0, 1.0);
        if (kpCloth * (1.0 - kpFar) > 0.02) {
          float kpWeave = kpNoise(vBind * 520.0) * 0.6 + kpNoise(vBind * vec3(160.0, 330.0, 160.0)) * 0.4;
          diffuseColor.rgb *= mix(1.0, 0.86 + 0.28 * kpWeave, kpCloth * (1.0 - kpFar));
        }`
        }`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = kpRough;')
      .replace(
        '#include <opaque_fragment>',
        `
        float kpFres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.6);
        outgoingLight += diffuseColor.rgb * vec3(1.0, 0.42, 0.24) * kpSkin * (0.05 + 0.3 * kpFres);
        outgoingLight += diffuseColor.rgb * kpCloth * kpFres * 0.16;
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => `kp-char-${opts.face ? 'f' : 'b'}`;
  return m;
}
export function eyeMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.rgb;')
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * 0.16;\n#include <opaque_fragment>');
  };
  return m;
}
