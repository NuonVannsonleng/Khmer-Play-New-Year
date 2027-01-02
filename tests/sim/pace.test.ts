import { describe, expect, it } from 'vitest';
import { firstStep, Pace, stepsFor } from '@/scene/pace';

const run = (p: Pace, sec: number, ms: (at: number) => number) => {
  for (let t = 0; t < sec * 1000;) {
    const m = ms(p.at);
    p.frame(m);
    t += m;
  }
};
describe('keeping the game smooth', () => {
  it('starts phones and laptops with shared graphics on the medium picture', () => {
    const s = stepsFor(3);
    expect(s[firstStep(s, { touch: true, memory: 8, gpu: 'Apple GPU' })].q).toBe('medium');
    const l = stepsFor(1);
    expect(l[firstStep(l, { touch: false, memory: 8, gpu: 'ANGLE (Intel, Intel(R) UHD Graphics Direct3D11)' })].q).toBe('medium');
    expect(l[firstStep(l, { touch: false, memory: 8, gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU)' })].q).toBe(
      'high',
    );
    expect(l[firstStep(l, { touch: true, memory: 2, gpu: 'Adreno (TM) 506' })].q).toBe('low');
  });
  it('has no step that changes nothing', () => {
    for (const d of [1, 1.25, 1.5, 2, 3]) {
      const s = stepsFor(d);
      for (let i = 1; i < s.length; i++) expect(s[i].q !== s[i - 1].q || s[i].dpr < s[i - 1].dpr).toBe(true);
    }
  });
  it('leaves a smooth device alone', () => {
    const p = new Pace(stepsFor(2), 2);
    run(p, 60, () => 16.7);
    expect(p.at).toBe(2);
  });
  it('draws less until a slow device keeps up, then stays there', () => {
    const p = new Pace(stepsFor(3), 2),
      cost = (at: number) => [60, 50, 40, 30, 24, 19, 14, 12, 10][at];
    run(p, 20, cost);
    expect(cost(p.at)).toBeLessThanOrEqual(20);
    const at = p.at;
    run(p, 120, cost);
    expect(p.at).toBe(at);
  });
  it('reacts when a laptop is unplugged during play', () => {
    const p = new Pace(stepsFor(1), 0);
    run(p, 20, () => 7);
    expect(p.at).toBe(0);
    run(p, 12, (at) => (at < 2 ? 30 : 15));
    expect(p.at).toBeGreaterThanOrEqual(2);
  });
  it('does not ruin the picture on a phone that limits itself to 30 a second', () => {
    const p = new Pace(stepsFor(3), 2);
    run(p, 60, () => 33.3);
    expect(p.step.q).toBe('low');
    expect(p.step.dpr).toBeGreaterThan(1);
  });
  it('ignores pauses such as switching to another app', () => {
    const p = new Pace(stepsFor(3), 2);
    for (let i = 0; i < 10; i++) {
      run(p, 1, () => 16.7);
      p.frame(3000);
    }
    expect(p.at).toBe(2);
  });
});
