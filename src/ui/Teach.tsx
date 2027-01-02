'use client';
import { useEffect, useMemo, useRef } from 'react';
import type { GameModeId, VariantId } from '@/games/core/types';
import { HOSTS } from '@/games/hosts';
import { modeKey } from '@/i18n';
import { session, useSession } from '@/store/session';
import { usePrefs } from '@/store/prefs';
import { rulesFor } from '@/tutorial/lesson';
import { Face } from './Dialog';
import { Controls } from './how';
import { Icon } from './Icon';
import { useT } from './hooks';
import { useNarrator } from './narrate';

/** Opens by itself the first time you play a game: a friend tells you the rules while the game is shown behind them. */
export function Teach({ mode, variant, done }: { mode: GameModeId; variant: VariantId; done(): void }) {
  const t = useT(),
    ref = useRef<HTMLDialogElement>(null),
    touch = useSession((s) => s.input === 'touch'),
    sound = usePrefs((s) => s.sound),
    pads = usePrefs((s) => s.pads),
    lines = useMemo(() => rulesFor(mode, variant), [mode, variant]),
    n = useNarrator(lines, true);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    const cancel = (e: Event) => {
      e.preventDefault();
      session.overlay(null);
    };
    d.addEventListener('cancel', cancel);
    return () => {
      d.removeEventListener('cancel', cancel);
      d.close();
    };
  }, []);
  return (
    <dialog ref={ref} className="teach" aria-labelledby="teach-title">
      <div className="teach-top">
        <button className="icon-btn hud-card" data-back aria-label={t('nav.close')} onClick={() => session.overlay(null)}>
          <Icon n="close" size={28} />
        </button>
        {!n.over && (
          <button className="btn btn-line teach-skip" data-skip onClick={done}>
            {t('teach.skip')}
            <Icon n="right" size={22} />
          </button>
        )}
      </div>
      <section className="teach-card">
        <h2 id="teach-title" className="text-lg font-bold text-[#ffd98a]">
          {t('teach.title', { game: t(modeKey(mode, 'name')) })}
        </h2>
        <div className="flex items-start gap-3">
          <span className={`teach-face ${n.on && !n.over ? 'talking' : ''}`} aria-hidden>
            <Face id={HOSTS[mode]} size={76} />
          </span>
          <div className="teach-say" aria-live="polite">
            <p className="teach-line" key={n.at}>
              {n.over ? t('lesson.ready') : n.text}
            </p>
            {!n.over && !n.km && n.khmer && (
              <p lang="km" className="teach-km mt-1 text-[15px] leading-relaxed text-[#5b524a]">
                {n.khmer}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex flex-1 gap-1.5" aria-hidden>
            {lines.map((_, i) => (
              <span key={i} className={`bit ${i < n.at ? 'bit-done' : i === n.at ? 'bit-on' : ''}`} />
            ))}
          </div>
          {!n.over && n.khmer && <span className="text-[13px] text-white/75">{t('teach.voice')}</span>}
          <button
            className="lesson-btn small"
            aria-pressed={!sound}
            aria-label={t(sound ? 'nav.soundOff' : 'nav.soundOn')}
            onClick={() => usePrefs.getState().set({ sound: !sound })}
          >
            <Icon n={sound ? 'sound' : 'mute'} size={24} />
          </button>
        </div>
        <div className="teach-keys">
          <p className="sr-only">{t('teach.keys')}</p>
          <Controls mode={mode} variant={variant} touch={touch || pads === 'always'} />
        </div>
        <div className="teach-go">
          <button className="lesson-btn" aria-label={t('lesson.back')} disabled={n.at === 0} onClick={() => n.go(n.at - 1)}>
            <Icon n="left" size={28} />
          </button>
          {n.over ? (
            <button className="btn btn-main btn-xl flex-1" data-start onClick={done}>
              <Icon n="play" size={26} />
              {t('teach.start')}
            </button>
          ) : (
            <>
              <button className="btn btn-two btn-xl flex-1" onClick={n.toggle}>
                <Icon n={n.on ? 'pause' : 'play'} size={26} />
                {t(n.on ? 'lesson.pause' : 'lesson.listen')}
              </button>
              <button className="lesson-btn" aria-label={t('lesson.next')} onClick={() => n.go(n.at + 1)}>
                <Icon n="right" size={28} />
              </button>
            </>
          )}
        </div>
      </section>
    </dialog>
  );
}
