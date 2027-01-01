import sharp from 'sharp';
import { noise3 } from './sdf';
/** Woven krama check: two-tone gingham with a fine contrast line, drawn from the cloth's grid logic rather than any photograph. Tiles over two checks. */
export async function kramaPng(a: string, b: string, line: string, size = 128): Promise<Uint8Array> {
  const h = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const A = h(a),
    B = h(b),
    L = h(line),
    px = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = x / size,
        v = y / size,
        warp = u < 0.5 ? 1 : 0,
        weft = v < 0.5 ? 1 : 0;
      let m = (warp + weft) / 2;
      if (m === 0.5) m = (x + y) % 4 < 2 ? 0.6 : 0.42; // twill-like mixing where the yarns cross
      const ln = Math.abs(u - 0.75) < 0.022 || Math.abs(v - 0.75) < 0.022 ? 0.55 : 0,
        th = 0.94 + 0.06 * (((x >> 1) + (y >> 1)) & 1) + noise3(x / 9, y / 9, 3) * 0.035;
      for (let c = 0; c < 3; c++) {
        let k = B[c] + (A[c] - B[c]) * m;
        k += (L[c] - k) * ln;
        px[(y * size + x) * 3 + c] = Math.max(0, Math.min(255, k * th));
      }
    }
  return new Uint8Array(
    await sharp(px, { raw: { width: size, height: size, channels: 3 } })
      .png({ palette: true, colours: 64 })
      .toBuffer(),
  );
}
