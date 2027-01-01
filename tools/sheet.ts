/** Contact sheet: npx tsx tools/sheet.ts out.png cols cellWidth a.png b.png ... */
import sharp from 'sharp';
const [out, cols, w, ...f] = process.argv.slice(2),
  C = Number(cols),
  W = Number(w),
  t = await Promise.all(f.map((x) => sharp(x).resize(W).png().toBuffer({ resolveWithObject: true }))),
  H = Math.max(...t.map((x) => x.info.height));
await sharp({ create: { width: C * W, height: Math.ceil(f.length / C) * H, channels: 3, background: '#222' } })
  .composite(t.map((x, i) => ({ input: x.data, left: (i % C) * W, top: Math.floor(i / C) * H })))
  .png()
  .toFile(out);
