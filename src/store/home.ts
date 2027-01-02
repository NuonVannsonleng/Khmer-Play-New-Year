import { create } from 'zustand';
import type { CopyKey } from '@/i18n/en';
import type { ItemKind } from '@/village/house';

/** What the house and the offering tables offer right now. The village writes it, the interface shows it. */
export interface HomeState {
  /** what one press would do */ act: CopyKey | null;
  upstairs: boolean;
  arranging: boolean;
  held: ItemKind | null;
  /** the carried thing fits here */ ok: boolean;
  full: boolean;
  /** the circle dance: you could join, or you are in it */ dance: 'can' | 'on' | null;
  /** standing at the shop */ shop: boolean;
  /** a short wish after lighting incense */ wish: number;
}
export const useHome = create<HomeState>(() => ({
  act: null,
  upstairs: false,
  arranging: false,
  held: null,
  ok: false,
  full: false,
  dance: null,
  shop: false,
  wish: 0,
}));
const KEY = 'khmer-play-house';
export const houseStorage = {
  read(): unknown {
    try {
      const s = window.localStorage.getItem(KEY);
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  },
  write(v: unknown) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(v));
    } catch {
      /* storage is off: the house simply starts fresh next time */
    }
  },
};
