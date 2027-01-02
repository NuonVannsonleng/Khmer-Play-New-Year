'use client';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { audio } from '@/audio/engine';
import { online, useNet } from '@/net/online';
import { listenKeys } from '@/store/input';
import { usePrefs } from '@/store/prefs';
import { session, useSession } from '@/store/session';
import { Friend, Games } from './Games';
import { VillageMap } from './Home';
import { Confirm, Match } from './Match';
import { Badges, Rules, Settings } from './Panels';
import { NetCards, RoomPanel } from './Room';
import { Menu } from './Menu';
import { Setup } from './Setup';
import { Teach } from './Teach';
import { Shop } from './Shop';
import { Walk } from './Walk';

/** The 3D bundle arrives on its own, so the page and its menus are usable first. */
const Stage = dynamic(() => import('./Stage'), { ssr: false });
export function App() {
  const screen = useSession((s) => s.screen),
    overlay = useSession((s) => s.overlay),
    menu = useSession((s) => s.menu),
    { locale, theme, motion, sound, levels, met, ready, load } = usePrefs(),
    stage = useSession((s) => s.stage);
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
  useEffect(() => audio.setLevels(levels), [levels]);
  // breeze in the village and at the games, never while the tab is hidden
  useEffect(() => {
    if (!ready || !sound || levels.ambience === 0) return;
    const run = () => audio.ambience(!document.hidden, theme === 'night');
    const first = () => {
      audio.unlock();
      window.setTimeout(run, 60);
    };
    run();
    window.addEventListener('pointerup', first, { once: true });
    window.addEventListener('keydown', first, { once: true });
    document.addEventListener('visibilitychange', run);
    return () => {
      window.removeEventListener('pointerup', first);
      window.removeEventListener('keydown', first);
      document.removeEventListener('visibilitychange', run);
      audio.ambience(false);
    };
  }, [ready, sound, theme, levels.ambience]);
  // one quiet sound per control: an open ring for the main choice, a damped one for going back
  useEffect(() => {
    const f = (e: MouseEvent) => {
      const b = (e.target as Element).closest?.('button, label.seg');
      if (!b || b.closest('.pad, .pad-row') || (b as HTMLButtonElement).disabled) return;
      if (b.matches('.btn-main')) audio.ring();
      else if (b.matches('[data-back], .btn-quiet')) audio.damp();
      else audio.tap();
    };
    document.addEventListener('click', f, true);
    return () => document.removeEventListener('click', f, true);
  }, []);
  // The first time you step into the yard, you pick a friend. Everything else can wait.
  useEffect(() => {
    if (ready && !met && stage === 'ready' && screen === 'hub' && !overlay && !menu) session.overlay({ kind: 'friend' });
  }, [ready, met, stage, screen, overlay, menu]);
  // a friend's link brings you to their room, as soon as you have chosen who to be
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    if (!ready || stage !== 'ready') return;
    const f = () => {
      if (useNet.getState().status !== 'off') return;
      const c = online.resume();
      setCode(c);
      // someone with an invitation wants to be there, not in a menu
      if (c) session.menu(false);
    };
    f();
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, [ready, stage]);
  useEffect(() => {
    if (!code || !met || screen !== 'hub' || overlay) return;
    session.overlay({ kind: 'room', code });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCode(null);
  }, [code, met, screen, overlay]);
  return (
    <>
      {ready && <Stage full />}
      {ready && (screen === 'match' ? <Match /> : menu ? <Menu /> : <Walk />)}
      <NetCards />
      {overlay?.kind === 'room' && <RoomPanel code={overlay.code} />}
      {overlay?.kind === 'games' && <Games mode={overlay.mode} />}
      {overlay?.kind === 'friend' && <Friend />}
      {overlay?.kind === 'map' && <VillageMap />}
      {overlay?.kind === 'rules' && <Rules mode={overlay.mode} variant={overlay.variant} />}
      {overlay?.kind === 'teach' && (
        <Teach key={`${overlay.mode}:${overlay.variant}`} mode={overlay.mode} variant={overlay.variant} done={overlay.then} />
      )}
      {overlay?.kind === 'settings' && <Settings />}
      {overlay?.kind === 'shop' && <Shop />}
      {overlay?.kind === 'badges' && <Badges />}
      {overlay?.kind === 'setup' && (
        <Setup
          key={`${overlay.mode}${overlay.local}${overlay.online}`}
          mode={overlay.mode}
          local={overlay.local}
          online={overlay.online}
        />
      )}
      {overlay?.kind === 'confirm' && <Confirm what={overlay.what} />}
    </>
  );
}
