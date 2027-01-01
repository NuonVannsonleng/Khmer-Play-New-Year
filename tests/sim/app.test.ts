import { beforeEach, describe, expect, it } from 'vitest';
import { en } from '@/i18n/en';
import { km } from '@/i18n/km';
import { MODES } from '@/games/registry';
import { MODE_IDS } from '@/games/core/types';
import { defaults, parseSaved, swapStorage, usePrefs } from '@/store/prefs';

describe('dictionaries', () => {
  const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  it('match key for key, with the same placeholders', () => {
    expect(Object.keys(km).sort()).toEqual(Object.keys(en).sort());
    for (const k of Object.keys(en) as (keyof typeof en)[]) {
      expect(holes(km[k]), k).toEqual(holes(en[k]));
      expect(km[k].trim().length, k).toBeGreaterThan(0);
    }
  });
  it('covers all eight modes', () => expect(Object.keys(MODES).sort()).toEqual([...MODE_IDS].sort()));
});

describe('saved preferences', () => {
  it('survives junk, old shapes and hostile values', () => {
    for (const raw of [null, '', '{', 'null', '[]', '42', '"x"', '{"best":[1],"seats":"no","badges":{},"offsetMs":"9"}'])
      expect(parseSaved(raw)).toEqual(defaults());
    const s = parseSaved(
      JSON.stringify({
        locale: 'km',
        theme: 'neon',
        offsetMs: 99999,
        badges: ['firstCatch', 'firstCatch', 'cheat'],
        best: { 'chol-chhoung:main:normal:std': 5, __proto__x: 1, 'bos-angkunh:main:easy:std': 'NaN' },
        seats: [{ name: 'x'.repeat(99), avatar: 'nobody' }],
      }),
    );
    expect(s.locale).toBe('km');
    expect(s.theme).toBe('day');
    expect(s.offsetMs).toBe(0);
    expect(s.badges).toEqual(['firstCatch']);
    expect(s.best).toEqual({ 'chol-chhoung:main:normal:std': 5 });
    expect(s.seats).toEqual(defaults().seats);
  });
});
describe('preference store', () => {
  let box: string | null = null;
  beforeEach(() => {
    box = null;
  });
  it('round-trips, and erasing keeps the settings', () => {
    swapStorage({
      read: () => box,
      write: (v) => {
        box = v;
        return true;
      },
      clear: () => {
        box = null;
      },
    });
    usePrefs.getState().load();
    usePrefs.getState().set({ locale: 'km', badges: ['onBeat'] });
    expect(parseSaved(box).badges).toEqual(['onBeat']);
    usePrefs.getState().wipe();
    expect(parseSaved(box)).toMatchObject({ locale: 'km', badges: [] });
  });
  it('keeps working for the visit when storage is off', () => {
    swapStorage({ read: () => null, write: () => false, clear: () => {} });
    usePrefs.getState().load();
    usePrefs.getState().set({ theme: 'night' });
    expect(usePrefs.getState()).toMatchObject({ theme: 'night', persistent: false });
  });
});
