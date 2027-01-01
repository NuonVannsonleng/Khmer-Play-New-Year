import { type Rng, rngAt } from './rng';

/** Deep copy of match state: plain data, sets, maps and random streams, keeping shared references shared. */
export function copy<T>(v: T, seen = new Map<object, unknown>()): T {
  if (typeof v === 'function') return ('state' in v ? rngAt((v as unknown as Rng).state) : v) as T;
  if (typeof v !== 'object' || v === null) return v;
  const had = seen.get(v);
  if (had) return had as T;
  if (Array.isArray(v)) {
    const a: unknown[] = new Array(v.length);
    seen.set(v, a);
    for (let i = 0; i < v.length; i++) a[i] = copy(v[i], seen);
    return a as T;
  }
  if (v instanceof Set) {
    const s = new Set(v);
    seen.set(v, s);
    return s as T;
  }
  if (v instanceof Map) {
    const m = new Map<unknown, unknown>();
    seen.set(v, m);
    v.forEach((x, k) => m.set(k, copy(x, seen)));
    return m as T;
  }
  const o: Record<string, unknown> = {};
  seen.set(v, o);
  for (const k of Object.keys(v)) o[k] = copy((v as Record<string, unknown>)[k], seen);
  return o as T;
}
/** A short fingerprint. Two phones with the same number are showing the same match. */
export function fingerprint(v: unknown): number {
  const text = JSON.stringify(v, (_, x: unknown) => (x instanceof Map ? [...x] : x instanceof Set ? [...x] : x)) ?? '';
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
