'use client';
import { useState } from 'react';
import { audio } from '@/audio/engine';
import { online } from '@/net/online';
import { buy, GOODS, type GoodId, onShelf, PAY, putOn, type Shelf, SHELVES, takeOff, type Why } from '@/shop/goods';
import { usePrefs } from '@/store/prefs';
import { session, useSession } from '@/store/session';
import { useShop } from '@/store/shop';
import { asset } from '@/url';
import { Dialog } from './Dialog';
import { Coin, Icon } from './Icon';
import { useT } from './hooks';

/** How many coins you have. In the village it is also the way into the shop. */
export function Purse() {
  const t = useT(),
    coins = usePrefs((s) => s.purse.coins);
  return (
    <button
      data-purse
      className="tool purse"
      aria-label={t('shop.open', { n: coins })}
      onClick={() => session.overlay({ kind: 'shop' })}
    >
      <Coin size={28} />
      <b className="tabular-nums">{coins}</b>
    </button>
  );
}
const WHYS = Object.keys(PAY) as Why[];
/** Try a thing on, then buy it. You stand beside the list the whole time, wearing it. */
export function Shop() {
  const t = useT(),
    purse = usePrefs((s) => s.purse),
    set = usePrefs((s) => s.set),
    { trying, back } = useShop(),
    [shelf, setShelf] = useState<Shelf>('hat'),
    [fresh, setFresh] = useState<GoodId | null>(null),
    price = trying ? GOODS[trying].price : 0,
    mine = !!trying && purse.owned.includes(trying),
    on = !!trying && purse.wear.includes(trying),
    short = Math.max(0, price - purse.coins),
    home = shelf === 'home',
    look = (g: GoodId | null, s: Shelf = shelf) => {
      useShop.setState({ trying: g, back: s === 'back' });
      session.dress();
    },
    keep = (p: typeof purse) => {
      set({ purse: p });
      online.me();
    };
  const press = () => {
    if (!trying) return;
    audio.unlock();
    if (!mine) {
      keep(buy(purse, trying));
      setFresh(trying);
      audio.coin();
    } else {
      keep({ ...purse, wear: on ? takeOff(purse.wear, trying) : putOn(purse.wear, trying) });
      if (on) useShop.setState({ trying: null });
      setFresh(null);
      audio.tap();
    }
    session.dress();
  };
  return (
    <Dialog
      clear
      title={t('shop.title')}
      onClose={() => session.overlay(null)}
      side={
        <span className="purse mr-1 flex items-center gap-1.5 px-2 text-lg" aria-label={t('shop.have', { n: purse.coins })}>
          <Coin size={26} />
          <b className="tabular-nums">{purse.coins}</b>
        </span>
      }
    >
      <div className="shop-tabs" role="group" aria-label={t('shop.title')}>
        {SHELVES.map((s) => (
          <button
            key={s}
            aria-pressed={s === shelf}
            className="shop-tab"
            onClick={() => {
              setShelf(s);
              setFresh(null);
              look(null, s);
            }}
          >
            {t(`shop.${s}`)}
          </button>
        ))}
      </div>
      <ul className="shop-grid">
        {onShelf(shelf).map((g) => {
          const own = purse.owned.includes(g);
          return (
            <li key={g}>
              <button
                data-good={g}
                aria-pressed={trying === g}
                className="good"
                onClick={() => {
                  setFresh(null);
                  look(trying === g ? null : g);
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={asset(`/goods/${g}.webp`)} alt="" width={160} height={160} data-dark={shelf === 'trail' || undefined} />
                <span className="good-name">{t(`good.${g}`)}</span>
                {own ? (
                  <span className="good-own">
                    <Icon n="check" size={18} />
                    {t(purse.wear.includes(g) ? 'shop.on' : 'shop.mine')}
                  </span>
                ) : (
                  <span className="good-price">
                    <Coin size={20} />
                    {GOODS[g].price}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <details className="my-5 rounded-2xl border border-line bg-panel px-4 py-2">
        <summary className="min-h-12 cursor-pointer content-center text-[17px] font-semibold">{t('shop.how')}</summary>
        <ul className="pb-2">
          {WHYS.map((w) => (
            <li key={w} className="flex items-center justify-between gap-3 py-1.5">
              <span>{t(`pay.${w}`)}</span>
              <b className="flex flex-none items-center gap-1 tabular-nums">
                +{PAY[w]} <Coin size={18} />
              </b>
            </li>
          ))}
        </ul>
        <p className="pb-2 text-[15px] text-soft">{t('shop.saved')}</p>
      </details>
      <div className="shop-foot">
        <p role="status" className="min-h-6 text-center text-[17px] font-semibold">
          {fresh && mine
            ? t(home ? 'shop.boughtHome' : 'shop.bought')
            : trying
              ? t(`good.${trying}`)
              : t(home ? 'shop.pickHome' : 'shop.pick')}
        </p>
        <div className="flex gap-2">
          {trying && home && mine ? (
            <button
              className="btn btn-main btn-xl flex-1"
              onClick={() => {
                session.overlay(null);
                session.goTo('bos-angkunh');
              }}
            >
              <Icon n="home" size={26} />
              {t('shop.house')}
            </button>
          ) : (
            <button
              data-buy
              className={`btn btn-xl flex-1 ${on ? 'btn-line' : 'btn-main'}`}
              disabled={!trying || (!mine && short > 0)}
              onClick={press}
            >
              {!trying ? (
                t('shop.choose')
              ) : mine ? (
                t(on ? 'shop.off' : 'shop.wear')
              ) : short > 0 ? (
                t('shop.more', { n: short })
              ) : (
                <>
                  {t('shop.buy')} <Coin size={24} /> {price}
                </>
              )}
            </button>
          )}
          {!home && (
            <button
              className="btn btn-two btn-lg flex-none"
              aria-pressed={back}
              aria-label={t('shop.turn')}
              onClick={() => useShop.setState({ back: !back })}
            >
              <Icon n="restart" size={26} />
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
/** What a match paid, added up, with the way to spend it. */
export function Earned() {
  const t = useT(),
    gains = useSession((s) => s.gains),
    me = useSession((s) => s.me),
    coins = usePrefs((s) => s.purse.coins);
  if (!gains.length) return null;
  return (
    <div data-earned className="rounded-[14px] border-2 border-gold bg-panel p-3">
      <p className="flex items-center gap-2 text-xl font-bold">
        <Coin size={30} />+{gains.reduce((a, g) => a + g.n, 0)} {t('shop.coins')}
        <span className="ml-auto text-base font-medium text-soft">{t('shop.have', { n: coins })}</span>
      </p>
      <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[15px] text-soft">
        {gains.map((g, i) => (
          <li key={i}>
            {t(`pay.${g.why}`)} <b className="text-fg">+{g.n}</b>
          </li>
        ))}
      </ul>
      {me === null && (
        <button
          className="btn btn-two mt-3 w-full"
          onClick={() => {
            session.exit();
            session.overlay({ kind: 'shop' });
          }}
        >
          <Icon n="bag" size={22} />
          {t('shop.visit')}
        </button>
      )}
    </div>
  );
}
