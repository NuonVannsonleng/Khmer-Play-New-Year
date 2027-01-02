'use client';
import { useMemo } from 'react';
import type { GameModeId, VariantId } from '@/games/core/types';
import { usePrefs } from '@/store/prefs';
import { session, useSession } from '@/store/session';
import { lessonFor, narrated } from '@/tutorial/lesson';
import { Icon } from './Icon';
import { useT } from './hooks';
import { useNarrator } from './narrate';

/** A person explains the game out loud, line by line, while the demonstration plays behind the panel. */
export function Lesson({ mode, variant }: { mode: GameModeId; variant: VariantId }) {
  const t = useT(),
    sound = usePrefs((s) => s.sound),
    hub = useSession((s) => s.screen === 'hub'),
    lines = useMemo(() => lessonFor(mode, variant), [mode, variant]),
    { at, on, over, line, text, km, khmer, toggle, go } = useNarrator(lines, hub);
  return (
    <section className="lesson" aria-label={t('lesson.title')}>
      <div className="flex gap-1" aria-hidden>
        {lines.map((l, i) => (
          <span key={i} className={`bit ${i < at ? 'bit-done' : i === at ? 'bit-on' : ''} ${'voice' in l ? '' : 'bit-read'}`} />
        ))}
      </div>
      {over ? (
        <div className="lesson-text">
          <p className="text-2xl font-bold">{t('lesson.ready')}</p>
        </div>
      ) : (
        <div className="lesson-text" aria-live="polite">
          <p className="lesson-who">
            <Icon n={khmer ? (sound ? 'sound' : 'mute') : 'hand'} size={20} />
            {t('voice' in line ? 'lesson.voice' : khmer ? 'teach.voice' : 'lesson.here')}
          </p>
          <p className="lesson-line" key={at}>
            {text}
          </p>
          {khmer && !km && (
            <p lang="km" className="mt-2 text-[15px] leading-relaxed text-white/75">
              {khmer}
            </p>
          )}
        </div>
      )}
      <div className="flex items-center gap-2">
        {over ? (
          <>
            <button className="btn btn-two btn-lg flex-1" onClick={() => go(0)}>
              <Icon n="restart" size={24} />
              {t('lesson.again')}
            </button>
            {hub && (
              <button
                className="btn btn-main btn-lg flex-1"
                onClick={() => session.overlay({ kind: 'setup', mode, local: false })}
              >
                <Icon n="play" size={24} />
                {t('lesson.play')}
              </button>
            )}
          </>
        ) : (
          <>
            <button className="lesson-btn" aria-label={t('lesson.back')} disabled={at === 0} onClick={() => go(at - 1)}>
              <Icon n="left" size={28} />
            </button>
            <button data-listen className="btn btn-main btn-lg flex-1" onClick={toggle}>
              <Icon n={on ? 'pause' : 'play'} size={26} />
              {t(on ? 'lesson.pause' : 'lesson.listen')}
            </button>
            <button className="lesson-btn" aria-label={t('lesson.next')} onClick={() => go(at + 1)}>
              <Icon n="right" size={28} />
            </button>
          </>
        )}
      </div>
      {!narrated(mode, variant) && <p className="text-sm text-white/80">{t('lesson.noVoice')}</p>}
    </section>
  );
}
