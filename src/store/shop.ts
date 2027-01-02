import { create } from 'zustand';
import { GOODS, type GoodId, putOn, type Wear } from '@/shop/goods';
import { usePrefs } from './prefs';

/** What you are looking at in the shop. Nothing of it is kept. */
export const useShop = create<{ trying: GoodId | null; /** seen from behind */ back: boolean }>(() => ({
  trying: null,
  back: false,
}));
/** What you have on right now, with the thing you are trying. */
export function wearing(): Wear {
  const w = usePrefs.getState().purse.wear,
    { trying } = useShop.getState();
  return trying && GOODS[trying].shelf !== 'home' ? putOn(w, trying) : w;
}
