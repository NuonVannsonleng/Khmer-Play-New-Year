'use client';
import { MODE_IDS, type GameModeId } from '@/games/core/types';
import { MODES } from '@/games/registry';
import { type CopyKey, modeKey, translate } from '@/i18n';
import { bestKey, usePrefs } from '@/store/prefs';
import { session, useSession } from '@/store/session';
import { Icon } from './Icon';
import { useT } from './hooks';

const open = (mode: GameModeId, local: boolean) => {
  useSession.setState({ selected: mode });
  session.overlay({ kind: 'setup', mode, local });
};
/** Both names always show. The reader's language leads. */
export function Names({ mode, big = false }: { mode: GameModeId; big?: boolean }) {
  const l = usePrefs((s) => s.locale),
    o = l === 'en' ? 'km' : 'en',
    k = modeKey(mode, 'name');
  return (
    <span className={big ? 'flex flex-wrap items-baseline gap-x-3' : 'block'}>
      <span
        lang={l}
        className={big ? 'text-2xl font-bold sm:text-[28px]' : 'block text-[17px] font-semibold'}
        style={{ lineHeight: l === 'km' ? 1.5 : 1.25 }}
      >
        {translate(l, k)}
      </span>
      <span lang={o} className={big ? 'text-lg text-soft' : 'block text-sm text-soft'} style={{ lineHeight: 1.55 }}>
        {translate(o, k)}
      </span>
    </span>
  );
}
const VARIANT: Partial<Record<GameModeId, CopyKey>> = { 'sdaech-chong': 'variant.challenges', 'kouh-traloak': 'variant.claps' };

export function Hub() {
  const t = useT(),
    sel = useSession((s) => s.selected),
    { best, difficulty, assist } = usePrefs(),
    m = MODES[sel],
    name = t(modeKey(sel, 'name'));
  return (
    <main className="mx-auto max-w-[1360px] px-3 pb-12 sm:px-6">
      <section
        aria-label={t('hub.featured')}
        className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8"
      >
        <div className="min-w-0">
          <h2>
            <Names mode={sel} big />
          </h2>
          <div key={sel} className="underline-in mt-1 h-[3px] w-14 rounded-full bg-terracotta" />
          <p className="mt-2 text-soft">{t(modeKey(sel, 'card'))}</p>
        </div>
        <div className="grid flex-none grid-cols-2 gap-2 sm:flex">
          <button className="btn btn-main sm:min-w-36" onClick={() => open(sel, false)}>
            <Icon n="play" size={18} />
            {t('hub.solo')}
          </button>
          <button className="btn btn-line sm:min-w-36" onClick={() => open(sel, true)}>
            <Icon n="two" size={20} />
            {t('hub.local')}
          </button>
        </div>
      </section>
      <h2 className="sr-only">{t('hub.choose')}</h2>
      <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        {MODE_IDS.map((id) => {
          const g = MODES[id],
            on = id === sel,
            n = t(modeKey(id, 'name')),
            b = best[bestKey(id, 'main', difficulty, assist)],
            v = VARIANT[id];
          return (
            <li
              key={id}
              className={`relative flex flex-col overflow-hidden rounded-[14px] border bg-panel ${on ? 'border-struct' : 'border-line'}`}
            >
              {on && <span aria-hidden className="check absolute inset-x-0 top-0 z-10 h-2" />}
              <button
                aria-pressed={on}
                onClick={() => {
                  session.select(id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="flex flex-1 items-stretch text-left sm:flex-col"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/thumbs/${id}.webp`}
                  alt=""
                  width={480}
                  height={270}
                  loading="lazy"
                  className="w-[104px] flex-none bg-[#b9d3e4] object-cover sm:aspect-[16/9] sm:w-full"
                />
                <span className="flex min-w-0 flex-1 flex-col p-3 sm:p-4">
                  <Names mode={id} />
                  <span className="mt-1 text-[15px] leading-snug sm:min-h-[2.6em]">{t(modeKey(id, 'card'))}</span>
                  <span className="mt-2 flex flex-wrap gap-x-2 text-[13px] text-soft">
                    <span>{t('hub.humans', { n: g.humans })}</span>
                    <span aria-hidden>·</span>
                    <span>{t(`diff.${g.difficulty}` as CopyKey)}</span>
                    <span aria-hidden>·</span>
                    <span>{t('hub.time', { t: g.seconds })}</span>
                  </span>
                  {(v || b) && (
                    <span className="mt-1 text-[13px] text-soft">
                      {b
                        ? t('hub.best', {
                            n: id === 'teanh-proat' ? '✓' : id === 'chab-kon-khlaeng' ? `${(b / 100).toFixed(1)} s` : b,
                          })
                        : v
                          ? t('hub.variant', { name: t(v) })
                          : ''}
                    </span>
                  )}
                </span>
              </button>
              <div className="grid grid-cols-2 gap-2 px-3 pb-3 sm:px-4 sm:pb-4">
                <button
                  className="btn btn-line btn-sm"
                  aria-label={t('hub.soloFor', { game: n })}
                  onClick={() => open(id, false)}
                >
                  {t('hub.solo')}
                </button>
                <button
                  className="btn btn-line btn-sm"
                  aria-label={t('hub.localFor', { game: n })}
                  onClick={() => open(id, true)}
                >
                  {t('hub.local')}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <span className="sr-only" aria-live="polite">
        {name} {m.seconds}
      </span>
    </main>
  );
}
