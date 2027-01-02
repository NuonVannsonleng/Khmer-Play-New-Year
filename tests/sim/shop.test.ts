import { describe, expect, it } from 'vitest';
import {
  buy,
  earnCoins,
  freshPurse,
  GOOD_IDS,
  GOODS,
  onShelf,
  PAY,
  putOn,
  readPurse,
  readWear,
  SHELVES,
  takeOff,
  WELCOME,
} from '@/shop/goods';
import { parseSaved } from '@/store/prefs';
import { en } from '@/i18n/en';
import { km } from '@/i18n/km';

describe('the shop', () => {
  it('takes the price once, and dresses you', () => {
    const p = { ...freshPurse(), coins: 100 },
      a = buy(p, 'hat-palm');
    expect(a.coins).toBe(40);
    expect(a.owned).toEqual(['hat-palm']);
    expect(a.wear).toEqual(['hat-palm']);
    expect(buy(a, 'hat-palm')).toBe(a);
  });
  it('sells nothing you cannot pay for', () => {
    const p = freshPurse();
    expect(buy(p, 'hat-gold')).toBe(p);
    expect(buy({ ...p, coins: GOODS['hat-gold'].price }, 'hat-gold').coins).toBe(0);
  });
  it('lets you wear one thing in each place', () => {
    const w = putOn(putOn(putOn([], 'neck-red'), 'hat-palm'), 'hat-star');
    expect(w).toEqual(['hat-star', 'neck-red']);
    expect(takeOff(w, 'hat-star')).toEqual(['neck-red']);
    // furniture goes in the house, not on your head
    expect(readWear(['home-tv', 'hat-palm', 'hat-star', 'x', 4])).toEqual(['hat-palm']);
  });
  it('pays for first times and badges only once', () => {
    let p = freshPurse();
    const a = earnCoins(p, 'first', 'lout-bav');
    p = a.purse;
    expect(a.gain).toEqual({ why: 'first', n: PAY.first });
    expect(earnCoins(p, 'first', 'lout-bav').gain).toBeNull();
    expect(earnCoins(p, 'play').purse.coins).toBe(WELCOME + PAY.first + PAY.play);
    expect(earnCoins(earnCoins(p, 'play').purse, 'play').gain).not.toBeNull();
  });
  it('can be reached: every game once is enough for the first things, and nothing is out of reach', () => {
    expect(WELCOME).toBeGreaterThanOrEqual(Math.min(...GOOD_IDS.map((g) => GOODS[g].price)));
    for (const s of SHELVES) expect(onShelf(s).length).toBeGreaterThan(2);
    expect(Math.max(...GOOD_IDS.map((g) => GOODS[g].price))).toBeLessThanOrEqual(15 * (PAY.first + PAY.play));
  });
  it('gives people who played before the shop opened what they had earned', () => {
    const s = parseSaved(JSON.stringify({ version: 2, done: ['lout-bav', 'pongrat'], badges: ['onBeat'] }));
    expect(s.purse.coins).toBe(WELCOME + 2 * PAY.first + PAY.badge);
    expect(earnCoins(s.purse, 'first', 'pongrat').gain).toBeNull();
    // and only once
    expect(parseSaved(JSON.stringify({ ...s, purse: { ...s.purse, coins: 3 } })).purse.coins).toBe(3);
  });
  it('survives a broken or edited save', () => {
    const r = readPurse({ coins: 'many', owned: ['hat-palm', 'car', 'hat-palm'], wear: ['hat-gold', 'neck-red'], paid: 7 });
    expect(r).toEqual({ coins: WELCOME, owned: ['hat-palm'], wear: [], paid: [] });
    expect(readPurse({ coins: -5 }).coins).toBe(0);
    expect(readPurse({ coins: 1e300 }).coins).toBeLessThan(1e7);
    expect(readPurse([1]).coins).toBe(WELCOME);
  });
  it('has a name for everything in both languages', () => {
    for (const g of GOOD_IDS) for (const l of [en, km]) expect((l as Record<string, string>)[`good.${g}`], g).toBeTruthy();
  });
});
