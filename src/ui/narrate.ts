import { useEffect, useState } from 'react';
import { audio } from '@/audio/engine';
import { type Line, said } from '@/tutorial/lesson';
import { asset } from '@/url';
import { useT } from './hooks';
import { usePrefs } from '@/store/prefs';

const wait = (sec: number) => new Promise<void>((r) => window.setTimeout(r, sec * 1000));
/** Time to read a short line without hurrying. */
const reading = (s: string) => Math.max(3.2, 1.4 + s.length * 0.062);

/** Goes through a lesson line by line, at the speed of the person speaking. */
export function useNarrator(lines: Line[], begin: boolean) {
  const t = useT(),
    km = usePrefs((s) => s.locale) === 'km',
    [at, setAt] = useState(0),
    [on, setOn] = useState(begin),
    over = at >= lines.length,
    line = lines[Math.min(at, lines.length - 1)],
    text = 'voice' in line ? (km ? line.voice.km : line.voice.en) : t(line.read);
  useEffect(() => {
    if (!on || over) return;
    let live = true;
    const voice = said(line),
      next = lines[at + 1] && said(lines[at + 1]);
    if (next) audio.prepare(asset(`/voice/${next.file}.mp3`));
    void (async () => {
      const from = performance.now();
      if (voice) {
        await audio.say(asset(`/voice/${voice.file}.mp3`));
        // someone who reads instead of listening gets the time it takes to read
        const reads = !km || !usePrefs.getState().sound,
          left = Math.max(voice.sec, reads ? reading(text) : 0) - (performance.now() - from) / 1000;
        if (live && left > 0.2) await wait(left);
        if (live) await wait(0.45);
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
  return {
    at,
    on,
    over,
    line,
    text,
    km,
    /** what is being said, in Khmer, for people reading another language */ khmer: said(line)?.km ?? null,
    toggle() {
      audio.unlock();
      setOn(!on);
    },
    go(i: number) {
      audio.unlock();
      setAt(Math.max(0, Math.min(lines.length, i)));
      if (i < lines.length) setOn(true);
    },
  };
}
