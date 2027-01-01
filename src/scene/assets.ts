import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { asset } from '@/url';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<GLTF>>();
export const loadGlb = (name: string): Promise<GLTF> => {
  let p = cache.get(name);
  if (!p) {
    p = loader.loadAsync(asset(`/models/${name}.glb`)).catch((e) => {
      cache.delete(name);
      throw e;
    });
    cache.set(name, p);
  }
  return p;
};
export const disposeObject = (o: THREE.Object3D) =>
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.isMesh) {
      m.geometry?.dispose();
      (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x?.dispose());
    }
  });
