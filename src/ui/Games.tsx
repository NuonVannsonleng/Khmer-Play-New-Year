'use client';
import { useEffect, useState } from 'react';
import { AVATARS, type AvatarId, MODE_IDS, type GameModeId } from '@/games/core/types';
import { MODES } from '@/games/registry';
import { type CopyKey, modeKey, translate } from '@/i18n';
import { online } from '@/net/online';
import { usePrefs } from '@/store/prefs';
import { session, useSession } from '@/store/session';
import { Dialog } from './Dialog';
import { Icon } from './Icon';
import { useT } from './hooks';
import { asset } from '@/url';

/** Both names always show. The reader's language leads. */
export function Names({ mode, big = false }: { mode: GameModeId; big?: boolean }) {
  const l = usePrefs((s) => s.locale),
    o = l === 'en' ? 'km' : 'en',
    k = modeKey(mode, 'name');
  return (
    <span className="block">
      <span
        lang={l}
        className={`block font-bold ${big ? 'text-[32px] sm:text-[36px]' : 'text-[19px]'}`}
        style={{ lineHeight: l === 'km' ? 1.5 : 1.2 }}
      >
        {translate(l, k)}
      </span>
      <span lang={o} className={`block text-soft ${big ? 'text-lg' : 'text-[15px]'}`} style={{ lineHeight: 1.5 }}>
        {translate(o, k)}
      </span>
    </span>
  );
}
/** Every game at once, for anyone who would rather pick than walk. */
export function Games({ mode }: { mode: GameModeId }) {
  const t = useT(),
    [sel, setSel] = useState(mode),
    done = usePrefs((s) => s.done),
    threeD = useSession((s) => s.stage === 'ready'),
    m = MODES[sel];
  useEffect(() => useSession.setState({ selected: sel }), [sel]);
  return (
    <Dialog kind="sheet" wide title={t('hub.choose')} onClose={() => session.overlay(null)}>
      <div className="games">
        <section aria-label={t('hub.featured')} className="games-detail">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={sel}
            src={asset(`/thumbs/${sel}.webp`)}
            alt=""
            width={480}
            height={270}
            className="w-full rounded-2xl bg-[#b9d3e4] object-cover"
          />
          <div className="mt-3">
            <h3>
              <Names mode={sel} big />
            </h3>
            <p className="mt-1 text-[17px]">{t(modeKey(sel, 'card'))}</p>
            <p className="mt-2 flex flex-wrap gap-x-2 text-[15px] text-soft">
              <span>{t('hub.humans', { n: m.humans })}</span>
              <span aria-hidden>·</span>
              <span>{t(`diff.${m.difficulty}` as CopyKey)}</span>
              <span aria-hidden>·</span>
              <span>{t('hub.time', { t: m.seconds })}</span>
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button className="btn btn-main btn-lg col-span-2" disabled={!threeD} onClick={() => session.guide(sel)}>
                <Icon n="pin" size={24} />
                {t('way.show')}
              </button>
              <button className="btn btn-two btn-lg" onClick={() => session.overlay({ kind: 'setup', mode: sel, local: false })}>
                <Icon n="play" size={24} />
                {t('hub.solo')}
              </button>
              <button className="btn btn-two btn-lg" onClick={() => session.overlay({ kind: 'setup', mode: sel, local: true })}>
                <Icon n="two" size={24} />
                {t('hub.local')}
              </button>
              <button
                className="btn btn-line"
                onClick={() => session.overlay({ kind: 'rules', mode: sel, variant: m.variants[0] })}
              >
                <Icon n="eye" size={22} />
                {t('hub.watch')}
              </button>
              <button className="btn btn-line" disabled={!threeD} onClick={() => session.goTo(sel)}>
                <Icon n="foot" size={22} />
                {t('way.now')}
              </button>
            </div>
          </div>
        </section>
        <ul className="games-list">
          {MODE_IDS.map((id) => {
            const on = id === sel;
            return (
              <li key={id}>
                <button aria-pressed={on} onClick={() => setSel(id)} className={`tile ${on ? 'tile-on' : ''}`}>
                  {on && <span aria-hidden className="check absolute inset-x-0 top-0 z-10 h-2.5" />}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={asset(`/thumbs/${id}.webp`)}
                    alt=""
                    width={480}
                    height={270}
                    className="aspect-[16/10] w-full bg-[#b9d3e4] object-cover"
                  />
                  <span className="block px-3 pt-2 pb-3">
                    <Names mode={id} />
                  </span>
                  {done.includes(id) && (
                    <span className="absolute top-4 right-2 z-10 grid h-9 w-9 place-items-center rounded-full bg-[#2c6b46] text-white">
                      <Icon n="check" size={24} />
                      <span className="sr-only">{t('walk.played')}</span>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Dialog>
  );
}
/** The first thing anyone sees: six faces and one button. */
export function Friend() {
  const t = useT(),
    { seats, locale, set } = usePrefs(),
    [who, setWho] = useState<AvatarId>(seats[0].avatar);
  const go = () => {
    void session.become(who);
    online.me();
    session.overlay(null);
  };
  return (
    <Dialog
      kind="sheet"
      wide
      title={t('friend.title')}
      onClose={go}
      side={
        <button
          type="button"
          className="btn btn-quiet"
          lang={locale === 'en' ? 'km' : 'en'}
          onClick={() => set({ locale: locale === 'en' ? 'km' : 'en' })}
        >
          {locale === 'en' ? 'ខ្មែរ' : 'English'}
        </button>
      }
    >
      <div role="radiogroup" aria-label={t('friend.title')} className="friends grid grid-cols-3 gap-2 sm:grid-cols-5 sm:gap-3">
        {AVATARS.map((a) => (
          <label key={a} className={`friend ${who === a ? 'friend-on' : ''}`}>
            <input
              type="radio"
              name="friend"
              value={a}
              checked={who === a}
              onChange={() => setWho(a)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            {who === a && <span aria-hidden className="check absolute inset-x-0 top-0 h-2.5" />}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={asset(`/portraits/${a}.webp`)}
              alt=""
              width={256}
              height={256}
              className="friend-pic w-full bg-[#cfe0ea] object-cover"
            />
            <span className="block py-1.5 text-center text-lg font-bold">{t(`who.${a}` as CopyKey)}</span>
          </label>
        ))}
      </div>
      <button className="btn btn-main btn-xl sticky bottom-2 mt-4 w-full" onClick={go}>
        {t('friend.go', { name: t(`who.${who}` as CopyKey) })}
        <Icon n="right" size={26} />
      </button>
    </Dialog>
  );
}
