import { existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MODE_IDS } from '@/games/core/types';
import { MODES } from '@/games/registry';
import { translate } from '@/i18n';
import { lessonFor, narrated, rulesFor, said } from '@/tutorial/lesson';
import { VOICES } from '@/tutorial/voices';

describe('narrated lessons', () => {
  it('has a file, words in both languages and a source for every spoken line', () => {
    for (const v of Object.values(VOICES).flat()) {
      const p = `public/voice/${v.file}.mp3`;
      expect(existsSync(p), p).toBe(true);
      // 48 kbit/s: the file is as long as the captions believe
      expect(Math.abs(statSync(p).size / 6000 - v.sec), p).toBeLessThan(0.5);
      expect(v.km).toMatch(/[\u1780-\u17ff]/);
      expect(v.en.length).toBeGreaterThan(10);
      expect(v.from).not.toBe('');
    }
  });
  it('gives every version of every game a voice first, then three things to do', () => {
    for (const m of MODE_IDS)
      for (const v of MODES[m].variants) {
        const l = lessonFor(m, v),
          reads = l.filter((x) => 'read' in x);
        expect('voice' in l[0], `${m} ${v}`).toBe(true);
        expect(reads).toHaveLength(3);
        for (const r of reads) for (const loc of ['en', 'km'] as const) expect(translate(loc, r.read)).not.toBe(r.read);
      }
  });
  it('only claims a spoken explanation where there is one', () => {
    expect(MODE_IDS.filter((m) => !narrated(m, MODES[m].variants[0])).sort()).toEqual(
      ['boum-teuk', 'kham-pekuok', 'lout-bav', 'pongrat'].sort(),
    );
  });
  it('speaks the rules of every version in the tutorial', () => {
    for (const m of MODE_IDS)
      for (const v of MODES[m].variants) {
        const l = rulesFor(m, v);
        expect(l).toHaveLength(3);
        for (const x of l) {
          const r = said(x),
            p = `public/voice/${r?.file}.mp3`;
          expect(r, `${m} ${v}`).not.toBeNull();
          expect(existsSync(p), p).toBe(true);
          expect(Math.abs(statSync(p).size / 6000 - r!.sec), p).toBeLessThan(0.5);
          expect(r!.sec, p).toBeLessThan(12);
        }
      }
  });
});
