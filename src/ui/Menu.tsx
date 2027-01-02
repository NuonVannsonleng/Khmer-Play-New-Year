'use client';
import { useEffect, useRef } from 'react';
import { audio } from '@/audio/engine';
import { useNet } from '@/net/online';
import { usePrefs } from '@/store/prefs';
import { session, useSession } from '@/store/session';
import type { CopyKey } from '@/i18n';
import { Face } from './Dialog';
import { Coin, Icon, Knot } from './Icon';
import { useT } from './hooks';

/** The first screen: the village dances behind it, and there is one big button. */
export function Menu() {
  const t = useT(),
    { locale, seats, met, purse, set } = usePrefs(),
    inside = useNet((s) => s.status === 'in'),
    covered = useSession((s) => !!s.overlay),
    play = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!covered) play.current?.focus({ preventScroll: true });
  }, [covered]);
  const go = () => {
    audio.unlock();
    session.menu(false);
    if (!met) session.overlay({ kind: 'friend' });
  };
  return (
    <main className="menu">
      <div className="menu-card">
        <div className="flex items-center gap-4">
          <Knot size={72} />
          <div className="min-w-0">
            <h1 className="menu-title">{locale === 'km' ? t('app.sub') : 'Khmer Play'}</h1>
            <p lang={locale === 'km' ? 'en' : 'km'} className="menu-sub">
              {locale === 'km' ? 'Khmer Play: New Year' : 'ល្បែងប្រជាប្រិយខ្មែរ'}
            </p>
          </div>
        </div>
        <nav aria-label={t('nav.menu')} className="menu-list">
          <button ref={play} data-play className="btn btn-main btn-xl" onClick={go}>
            <Icon n="play" size={30} />
            {t('walk.play')}
          </button>
          <button
            className="btn btn-line btn-lg"
            onClick={() => {
              go();
              if (met) session.overlay({ kind: 'room' });
            }}
          >
            <Icon n="two" size={26} />
            {t(inside ? 'menu.room' : 'net.play')}
          </button>
          <button className="btn btn-line btn-lg" onClick={() => session.overlay({ kind: 'friend' })}>
            <Face id={seats[0].avatar} size={40} />
            <span>
              {t('menu.who')}
              <span className="ml-2 font-medium text-soft">{t(`who.${seats[0].avatar}` as CopyKey)}</span>
            </span>
          </button>
          <button
            className="btn btn-line btn-lg"
            onClick={() => {
              audio.unlock();
              session.overlay({ kind: 'shop' });
            }}
          >
            <Icon n="bag" size={26} />
            {t('shop.title')}
            <span className="flex items-center gap-1 font-medium text-soft">
              <Coin size={20} />
              {purse.coins}
            </span>
          </button>
          <button className="btn btn-line btn-lg" onClick={() => session.overlay({ kind: 'settings' })}>
            <Icon n="gear" size={26} />
            {t('nav.settings')}
          </button>
        </nav>
        <button
          className="btn btn-quiet self-center"
          lang={locale === 'en' ? 'km' : 'en'}
          onClick={() => set({ locale: locale === 'en' ? 'km' : 'en' })}
        >
          {locale === 'en' ? 'ភាសាខ្មែរ' : 'English'}
        </button>
      </div>
    </main>
  );
}
