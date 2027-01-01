/**
 * Online, two phones run the same match and only exchange button presses, so every step must come out identical.
 * Browsers may round sin, exp and friends differently in the last digit. These use only + - * / and sqrt, which
 * the language defines exactly. The polynomials are the classic fdlibm ones; the error is far below anything visible.
 */
const PIO2_1 = 1.57079632673412561417,
  PIO2_1T = 6.07710050650619224932e-11,
  INV = 0.6366197723675814;
const ks = (x: number) => {
  const z = x * x;
  return (
    x +
    x *
      z *
      (-1.66666666666666324348e-1 +
        z *
          (8.33333333332248946124e-3 +
            z *
              (-1.98412698298579493134e-4 +
                z * (2.75573137070700676789e-6 + z * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10)))))
  );
};
const kc = (x: number) => {
  const z = x * x;
  return (
    1 -
    0.5 * z +
    z *
      z *
      (4.16666666666666019037e-2 +
        z *
          (-1.38888888888741095749e-3 +
            z *
              (2.48015872894767294178e-5 +
                z * (-2.75573143513906633035e-7 + z * (2.0875723212981748279e-9 + z * -1.13596475577881948265e-11)))))
  );
};
const turn = (x: number, q: number) => {
  const n = Math.round(x * INV),
    r = x - n * PIO2_1 - n * PIO2_1T;
  switch ((((n + q) % 4) + 4) % 4) {
    case 0:
      return ks(r);
    case 1:
      return kc(r);
    case 2:
      return -ks(r);
    default:
      return -kc(r);
  }
};
export const sin = (x: number) => turn(x, 0);
export const cos = (x: number) => turn(x, 1);
const LN2_HI = 6.9314718036912381649e-1,
  LN2_LO = 1.90821492927058770002e-10;
export function exp(x: number): number {
  if (x < -700) return 0;
  const k = Math.round(x * 1.442695040888963387),
    r = x - k * LN2_HI - k * LN2_LO;
  let t = 1,
    s = 1;
  for (let i = 1; i < 16; i++) {
    t = (t * r) / i;
    s += t;
  }
  for (let i = 0; i < k; i++) s *= 2;
  for (let i = 0; i > k; i--) s /= 2;
  return s;
}
const A = [
  3.33333333333329318027e-1, -1.99999999998764832476e-1, 1.42857142725034663711e-1, -1.1111110405462355788e-1,
  9.09088713343650656196e-2, -7.69187620504482999495e-2, 6.66107313738753120669e-2, -5.83357013379057348645e-2,
  4.97687799461593236017e-2, -3.6531572744216915527e-2, 1.62858201153657823623e-2,
];
/** x from 0 to 1 */
const at01 = (x: number) => {
  let base = 0;
  if (x > 0.4142135623730951) {
    base = 0.7853981633974483;
    x = (x - 1) / (x + 1);
  }
  const z = x * x;
  let p = 0;
  for (let i = A.length - 1; i >= 0; i--) p = A[i] + z * p;
  return base + (x - x * z * p);
};
export function atan2(y: number, x: number): number {
  const ax = Math.abs(x),
    ay = Math.abs(y);
  if (!ax && !ay) return 0;
  let a = ay <= ax ? at01(ay / ax) : 1.5707963267948966 - at01(ax / ay);
  if (x < 0) a = 3.141592653589793 - a;
  return y < 0 ? -a : a;
}
export const hypot = (...v: number[]) => {
  let s = 0;
  for (const x of v) s += x * x;
  return Math.sqrt(s);
};
export const sq = (x: number) => x * x;
