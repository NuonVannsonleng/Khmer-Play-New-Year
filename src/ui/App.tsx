'use client';
import dynamic from 'next/dynamic';
import { useEffect } from 'react';
import { audio } from '@/audio/engine';
import { listenKeys } from '@/store/input';
import { usePrefs } from '@/store/prefs';
import { useSession } from '@/store/session';
import { Header } from './Header';
import { Hub } from './Hub';
import { Confirm, Match } from './Match';
import { Badges, Rules, Settings } from './Panels';
import { Setup } from './Setup';

/** The 3D bundle arrives on its own, so the page and its menus are usable first. */
const Stage = dynamic(() => import('./Stage'), { ssr: false });
export function App() {
  const screen = useSession((s) => s.screen),
    overlay = useSession((s) => s.overlay),
    { locale, theme, motion, sound, ready, load } = usePrefs(),
    full = screen === 'match' || overlay?.kind === 'rules';
  useEffect(() => {
    load();
    if (window.matchMedia('(pointer: coarse)').matches) useSession.setState({ input: 'touch' });
    return listenKeys();
  }, [load]);
  useEffect(() => {
    const r = document.documentElement;
    r.lang = locale;
    r.dataset.theme = theme;
  }, [locale, theme]);
  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)'),
      f = () => {
        document.documentElement.dataset.motion = motion === 'less' || (motion === 'auto' && m.matches) ? 'less' : 'full';
      };
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [motion]);
  useEffect(() => {
    audio.mute(!sound);
  }, [sound]);
  useEffect(() => {
    document.body.style.overflow = full || overlay ? 'hidden' : '';
  }, [full, overlay]);
  return (
    <>
      {screen === 'hub' && <Header />}
      <div className={screen === 'hub' ? 'h-[38vh] min-h-[220px] w-full sm:h-[43vh]' : ''}>{ready && <Stage full={full} />}</div>
      {screen === 'hub' ? <Hub /> : <Match />}
      {overlay?.kind === 'rules' && <Rules mode={overlay.mode} variant={overlay.variant} />}
      {overlay?.kind === 'settings' && <Settings />}
      {overlay?.kind === 'badges' && <Badges />}
      {overlay?.kind === 'setup' && <Setup key={overlay.mode + overlay.local} mode={overlay.mode} local={overlay.local} />}
      {overlay?.kind === 'confirm' && <Confirm what={overlay.what} />}
    </>
  );
}
