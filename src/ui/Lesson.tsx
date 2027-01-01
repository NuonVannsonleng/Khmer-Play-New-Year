'use client';
import { useEffect, useMemo, useState } from 'react';
import { audio } from '@/audio/engine';
import type { GameModeId, VariantId } from '@/games/core/types';
import { usePrefs } from '@/store/prefs';
import { session, useSession } from '@/store/session';
import { lessonFor, narrated } from '@/tutorial/lesson';
import { asset } from '@/url';
import { Icon } from './Icon';
import { useT } from './hooks';

const wait = (sec: number) => new Promise<void>((r) => window.setTimeout(r, sec * 1000));
/** Time to read a short line without hurrying. */
const reading = (s: string) => Math.max(3.2, 1.4 + s.length * 0.062);

/** A person explains the game out loud, line by line, while the demonstration plays behind the panel. */
export function Lesson({ mode, variant }: { mode: GameModeId; variant: VariantId }) {
  const t = useT(),
    km = usePrefs((s) => s.locale) === 'km',
    sound = usePrefs((s) => s.sound),
    hub = useSession((s) => s.screen === 'hub'),
    lines = useMemo(() => lessonFor(mode, variant), [mode, variant]),
    [at, setAt] = useState(0),
    [on, setOn] = useState(hub),
    line = lines[Math.min(at, lines.length - 1)],
    over = at >= lines.length,
    text = 'voice' in line ? (km ? line.voice.km : line.voice.en) : t(line.read);
  useEffect(() => {
    if (!on || over) return;
    let live = true;
    const next = lines[at + 1];
    if (next && 'voice' in next) audio.prepare(asset(`/voice/${next.voice.file}.mp3`));
    void (async () => {
      const from = performance.now();
      if ('voice' in line) {
        await audio.say(asset(`/voice/${line.voice.file}.mp3`));
        // no sound on this device: leave the words up for as long as the sentence takes
        const left = line.voice.sec - (performance.now() - from) / 1000;
        if (live && left > 0.2) await wait(left);
        if (live) await wait(0.35);
      } else await wait(reading(text));
      if (live) setAt((i) => i + 1);
    })();
    return () => {
      live = false;
      audio.hush();
    };
    // the words changing language must not restart the sentence
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, at, lines, over]);
  const go = (i: number) => {
    audio.unlock();
    setAt(Math.max(0, Math.min(lines.length - 1, i)));
    setOn(true);
  };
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
            <Icon n={'voice' in line ? (sound ? 'sound' : 'mute') : 'hand'} size={20} />
            {t('voice' in line ? 'lesson.voice' : 'lesson.here')}
          </p>
          <p className="lesson-line" key={at}>
            {text}
          </p>
          {'voice' in line && !km && (
            <p lang="km" className="mt-2 text-[15px] leading-relaxed text-white/75">
              {line.voice.km}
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
            <button
              data-listen
              className="btn btn-main btn-lg flex-1"
              onClick={() => {
                audio.unlock();
                setOn(!on);
              }}
            >
              <Icon n={on ? 'pause' : 'play'} size={26} />
              {t(on ? 'lesson.pause' : 'lesson.listen')}
            </button>
            <button
              className="lesson-btn"
              aria-label={t('lesson.next')}
              onClick={() => (at + 1 < lines.length ? go(at + 1) : setAt(at + 1))}
            >
              <Icon n="right" size={28} />
            </button>
          </>
        )}
      </div>
      {!narrated(mode, variant) && <p className="text-sm text-white/80">{t('lesson.noVoice')}</p>}
    </section>
  );
}
