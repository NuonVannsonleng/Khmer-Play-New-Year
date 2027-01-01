/** Small pictures of the furniture for the house shelf. BASE=… npx tsx tools/itemshots.ts public/items */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { ITEM_KINDS } from '../src/village/house';
import { launch, open, ready } from '../tests/browser/lib';
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const b = await launch(),
  { page } = await open(b, [600, 600], { quality: 'high' });
await ready(page);
await page.evaluate(() => (window as any).khmerPlay.director.village.settled);
for (const kind of ITEM_KINDS) {
  const data = await page.evaluate((k) => {
    const K = (window as any).khmerPlay,
      d = K.director,
      s = d.scene,
      o = d.world.map.item(k),
      was = s.children.map((c: any) => c.visible),
      sky = [s.background, s.fog];
    s.children.forEach((c: any) => (c.visible = !!c.isLight));
    s.background = s.fog = null;
    o.position.set(0, 0, 0);
    s.add(o);
    // measure it
    let r = 0,
      top = 0;
    o.traverse((n: any) => {
      if (!n.isMesh) return;
      const p = n.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i)));
        top = Math.max(top, p.getY(i));
      }
    });
    const C = d.camera,
      D = Math.max(r * 2.1, top * 1.15, 0.5) / (2 * Math.tan(0.24)) + 0.2;
    C.position.set(D * 0.5, top / 2 + D * 0.42, D * 0.76);
    C.fov = 27.5;
    C.aspect = 1;
    C.updateProjectionMatrix();
    C.lookAt(0, top / 2, 0);
    C.updateMatrixWorld();
    const col = K.gl.getClearAlpha();
    K.gl.setClearAlpha(0);
    K.gl.toneMappingExposure *= 2.1;
    K.gl.render(s, C);
    const png = (K.gl.domElement as HTMLCanvasElement).toDataURL('image/png').split(',')[1];
    K.gl.setClearAlpha(col);
    K.gl.toneMappingExposure /= 2.1;
    s.remove(o);
    s.children.forEach((c: any, i: number) => (c.visible = was[i]));
    [s.background, s.fog] = sky;
    return png;
  }, kind);
  await sharp(Buffer.from(data, 'base64')).resize(128, 128).webp({ quality: 86 }).toFile(`${out}/${kind}.webp`);
}
await b.close();
