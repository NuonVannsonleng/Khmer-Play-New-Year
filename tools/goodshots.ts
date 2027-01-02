/** Pictures of everything the shop sells, drawn from the real models. BASE=… npx tsx tools/goodshots.ts public/goods */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { GOOD_IDS } from '../src/shop/goods';
import { launch, open, ready } from '../tests/browser/lib';
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const b = await launch(),
  { page } = await open(b, [600, 600], { quality: 'high' });
await ready(page);
await page.evaluate(() => (window as any).khmerPlay.director.village.settled);
for (const id of GOOD_IDS) {
  const data = await page.evaluate((id) => {
    const K = (window as any).khmerPlay,
      d = K.director,
      s = d.scene,
      o = d.village.sample(id),
      was = s.children.map((c: any) => c.visible),
      sky = [s.background, s.fog];
    s.children.forEach((c: any) => (c.visible = !!c.isLight));
    s.background = s.fog = null;
    o.position.set(0, 0, 0);
    s.add(o);
    const lo = [9, 9, 9],
      hi = [-9, -9, -9];
    o.updateMatrixWorld(true);
    o.traverse((n: any) => {
      if (!n.isMesh) return;
      const p = n.geometry.attributes.position,
        v = n.position.clone();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(n.matrixWorld);
        [v.x, v.y, v.z].forEach((q, k) => {
          lo[k] = Math.min(lo[k], q);
          hi[k] = Math.max(hi[k], q);
        });
      }
    });
    // a lantern on a long pole: show the lantern
    if (id === 'back-star') lo[1] = hi[1] - 0.62;
    const C = d.camera,
      m = lo.map((q, k) => (q + hi[k]) / 2),
      // things for the back are seen from the back
      back = id.startsWith('back') ? -1 : 1,
      wide = Math.max(hi[0] - lo[0], (hi[1] - lo[1]) * 1.02, (hi[2] - lo[2]) * 0.8),
      D = (wide * 1.22) / (2 * Math.tan(0.24)) + 0.1;
    C.clearViewOffset();
    C.position.set(m[0] + D * 0.36 * back, m[1] + D * 0.3, m[2] + D * 0.88 * back);
    C.fov = 27.5;
    C.near = 0.02;
    C.aspect = 1;
    C.updateProjectionMatrix();
    C.lookAt(m[0], m[1], m[2]);
    C.updateMatrixWorld();
    const col = K.gl.getClearAlpha();
    K.gl.setClearAlpha(0);
    K.gl.toneMappingExposure *= 2.9;
    K.gl.render(s, C);
    const png = (K.gl.domElement as HTMLCanvasElement).toDataURL('image/png').split(',')[1];
    K.gl.setClearAlpha(col);
    K.gl.toneMappingExposure /= 2.9;
    s.remove(o);
    s.children.forEach((c: any, i: number) => (c.visible = was[i]));
    [s.background, s.fog] = sky;
    return png;
  }, id);
  await sharp(Buffer.from(data, 'base64')).resize(192, 192).webp({ quality: 84 }).toFile(`${out}/${id}.webp`);
}
await b.close();
