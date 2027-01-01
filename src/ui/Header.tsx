'use client';
import { audio } from '@/audio/engine';
import { usePrefs } from '@/store/prefs';
import { session, useSession } from '@/store/session';
import { Icon, Knot } from './Icon';
import { useT } from './hooks';

export function LangSwitch() {
  const { locale, set } = usePrefs(),
    t = useT();
  return (
    <div role="group" aria-label={t('nav.language')} className="flex flex-none rounded-xl border border-line p-0.5">
      {(
        [
          ['en', 'EN'],
          ['km', 'ខ្មែរ'],
        ] as const
      ).map(([l, n]) => (
        <button
          key={l}
          lang={l}
          aria-pressed={locale === l}
          onClick={() => set({ locale: l })}
          className={`min-h-11 min-w-11 ${locale === l ? 'max-sm:hidden' : ''} rounded-[10px] px-2.5 text-sm font-semibold ${locale === l ? 'bg-struct text-page' : 'text-fg hover:bg-[var(--chip)]'}`}
        >
          {n}
        </button>
      ))}
    </div>
  );
}
export function Header() {
  const t = useT(),
    { theme, sound, set } = usePrefs(),
    selected = useSession((s) => s.selected);
  return (
    <header className="mx-auto flex h-[60px] max-w-[1360px] items-center justify-between gap-2 px-3 sm:h-[68px] sm:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        <Knot size={34} />
        <div className="min-w-0 leading-tight">
          <h1 lang="en" className="truncate text-[14px] font-bold min-[390px]:text-[15px] sm:text-lg">
            Khmer Play: New Year
          </h1>
          <p lang="km" className="truncate text-[11px] text-soft sm:text-[13px]" style={{ lineHeight: 1.5 }}>
            ល្បែងប្រជាប្រិយខ្មែរ
          </p>
        </div>
      </div>
      <nav className="flex items-center gap-0.5 sm:gap-1">
        <LangSwitch />
        <span className="hidden items-center gap-1 md:flex">
          <button
            className="icon-btn"
            aria-label={theme === 'day' ? t('nav.toNight') : t('nav.toDay')}
            onClick={() => set({ theme: theme === 'day' ? 'night' : 'day' })}
          >
            <Icon n={theme === 'day' ? 'moon' : 'sun'} />
          </button>
          <button
            className="icon-btn"
            aria-label={sound ? t('nav.soundOff') : t('nav.soundOn')}
            onClick={() => {
              audio.unlock();
              set({ sound: !sound });
            }}
          >
            <Icon n={sound ? 'sound' : 'mute'} />
          </button>
          <button className="icon-btn" aria-label={t('nav.badges')} onClick={() => session.overlay({ kind: 'badges' })}>
            <Icon n="badge" />
          </button>
          <button
            className="btn btn-quiet btn-sm"
            onClick={() => session.overlay({ kind: 'rules', mode: selected, variant: 'main' })}
          >
            <Icon n="book" />
            {t('nav.howTo')}
          </button>
        </span>
        <button
          className="icon-btn md:hidden"
          aria-label={t('nav.howTo')}
          onClick={() => session.overlay({ kind: 'rules', mode: selected, variant: 'main' })}
        >
          <Icon n="book" />
        </button>
        <button className="icon-btn" aria-label={t('nav.settings')} onClick={() => session.overlay({ kind: 'settings' })}>
          <Icon n="gear" />
        </button>
      </nav>
    </header>
  );
}
