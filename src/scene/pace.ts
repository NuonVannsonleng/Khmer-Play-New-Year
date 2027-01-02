import type { Quality } from './lod';

export interface Step {
  q: Quality;
  /** most dots drawn per point of the screen */ dpr: number;
}
const STEPS: Step[] = [
  { q: 'high', dpr: 2 },
  { q: 'high', dpr: 1.5 },
  { q: 'medium', dpr: 1.75 },
  { q: 'medium', dpr: 1.4 },
  { q: 'low', dpr: 1.4 },
  { q: 'low', dpr: 1.15 },
  { q: 'low', dpr: 0.95 },
  { q: 'low', dpr: 0.75 },
  { q: 'low', dpr: 0.6 },
];
/** The steps that make a difference on this screen. */
export const stepsFor = (screen: number): Step[] =>
  STEPS.map((s) => ({ q: s.q, dpr: Math.min(s.dpr, screen) })).filter(
    (s, i, a) => !i || s.q !== a[i - 1].q || s.dpr < a[i - 1].dpr,
  );
/** Where to begin, from what the device says about itself. */
export function firstStep(steps: Step[], d: { touch: boolean; memory: number; gpu: string }): number {
  const weak =
      /Mali-[GT]?[1-6]\d\b|Adreno.*\b[2-5]\d\d\b|PowerVR|SwiftShader|llvmpipe|Basic Render/i.test(d.gpu) || d.memory <= 3,
    shared = /Intel|UHD|Iris|Radeon(\(TM\))? (Graphics|Vega)|Vega \d/i.test(d.gpu) && !/\bArc\b/i.test(d.gpu),
    want: Quality = weak ? 'low' : d.touch || shared || d.memory <= 4 ? 'medium' : 'high';
  return steps.findIndex((s) => s.q === want);
}
const mid = (a: number[], q: number) => a[Math.min(a.length - 1, Math.floor(a.length * q))];
/**
 * Keeps the game smooth: watches how long frames really take and draws less when a device cannot keep up, such as a
 * laptop on its battery or a phone that has become warm. It gives detail back carefully once things are calm again.
 */
export class Pace {
  private list: number[] = [];
  private time = 0;
  private wait = 2.5;
  private calm = 0;
  private best: number;
  private first = 0;
  private held = 0;
  constructor(
    private steps: Step[],
    public at: number,
    best = at,
  ) {
    this.best = best;
  }
  get step() {
    return this.steps[this.at];
  }
  /** Forget what was measured, after loading something or coming back to the page. */
  rest(sec = 1.2) {
    this.list = [];
    this.time = 0;
    this.wait = Math.max(this.wait, sec);
  }
  private go(to: number) {
    this.at = Math.max(0, Math.min(this.steps.length - 1, to));
    this.calm = 0;
    this.rest(0.9);
    return true;
  }
  /** One drawn frame, in milliseconds. True when the step has changed. */
  frame(ms: number): boolean {
    if (ms > 400) {
      this.rest();
      return false;
    }
    if (this.wait > 0) {
      this.wait -= ms / 1000;
      return false;
    }
    this.list.push(ms);
    this.time += ms;
    if (this.time < 900 || this.list.length < 12) return false;
    const a = this.list.sort((x, y) => x - y),
      m = mid(a, 0.6),
      late = mid(a, 0.95);
    this.list = [];
    this.time = 0;
    if (this.held) {
      // the device limits itself, as phones do to save power; drawing less would not help
      if (m < this.held * 1.3) return false;
      this.held = 0;
    }
    if (m > 20.5) {
      this.first ||= m;
      if (this.at < this.steps.length - 1) {
        this.best = Math.max(this.best, this.at + 1);
        return this.go(this.at + (m > 34.5 ? 2 : 1));
      }
      if (Math.abs(m - this.first) < this.first * 0.1) {
        this.held = m;
        const back = this.steps.findIndex((s) => s.q === 'low');
        if (back >= 0 && back < this.at) return this.go(back);
      }
      return false;
    }
    this.first = 0;
    this.calm = m < 18 && late < 26 ? this.calm + 0.9 : 0;
    if (this.calm > 24 && this.at > this.best) return this.go(this.at - 1);
    return false;
  }
}
