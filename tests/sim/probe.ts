import { createSim } from '@/games/registry';
import { MODE_IDS, type VariantId, type GameModeId } from '@/games/core/types';
import { cfg, count, run } from './helpers';
const cases: [GameModeId, VariantId][] = [
  ...MODE_IDS.map((m) => [m, 'main'] as [GameModeId, VariantId]),
  ['sdaech-chong', 'challenges'],
  ['kouh-traloak', 'claps'],
];
async function main() {
  for (const [m, v] of cases)
    for (const d of ['easy', 'normal', 'hard'] as const) {
      const S: number[][] = [];
      let dur = 0;
      const kinds: Record<string, number> = {};
      const N = 24;
      for (let i = 0; i < N; i++) {
        const s = await createSim(cfg(m, ['bot', 'bot'], { seed: 100 + i * 31, difficulty: d, variant: v }));
        const ev = run(s);
        S.push([...s.outcome()!.scores]);
        dur += s.tick / 60;
        for (const e of ev) kinds[e.type] = (kinds[e.type] ?? 0) + 1;
        s.dispose();
        void count;
      }
      const avg = (k: number) => (S.reduce((a, b) => a + b[k], 0) / N).toFixed(0);
      const keys = [
        'catch',
        'tag',
        'miss',
        'tip',
        'clear',
        'reclaim',
        'seat',
        'tagged',
        'laps',
        'blocked',
        'tail',
        'safe',
        'match',
        'nomatch',
        'touch',
        'out',
        'win',
        'lose',
        'draw',
        'surge',
        'botSurge',
        'feint',
        'dash',
      ];
      console.log(
        `${m}/${v} ${d}`.padEnd(32),
        `avg ${avg(0)} : ${avg(1)}`.padEnd(18),
        `${(dur / N).toFixed(0)}s`,
        keys
          .filter((k) => kinds[k])
          .map((k) => `${k} ${(kinds[k] / N).toFixed(1)}`)
          .join(', '),
      );
    }
}
void main();
import { ChabSim } from '@/games/chab-kon-khlaeng/sim';
for (const d of ['easy', 'normal', 'hard'] as const) {
  const T: number[] = [],
    U: number[] = [];
  for (let i = 0; i < 20; i++) {
    const a = new ChabSim(cfg('chab-kon-khlaeng', ['human', 'bot'], { seed: i, difficulty: d }));
    run(a);
    T.push(a.outcome()!.scores[0]);
    const b = new ChabSim(cfg('chab-kon-khlaeng', ['human', 'bot'], { seed: i, difficulty: d }));
    run(b, (x) => {
      const s = x.snapshot(),
        t = s.chain[3],
        g = Math.hypot(s.hawk.x - t.x, s.hawk.z - t.z) || 1;
      x.input(0, {
        t: 'axis',
        x: (t.x + ((s.hawk.x - t.x) / g) * 1.6 - s.hen.x) * 2,
        y: (t.z + ((s.hawk.z - t.z) / g) * 1.6 - s.hen.z) * 2,
      });
    });
    U.push(b.outcome()!.scores[0]);
  }
  console.log('chab idle', d, T.map((x) => x.toFixed(0)).join(' '), '| follow, no block', U.map((x) => x.toFixed(0)).join(' '));
}
