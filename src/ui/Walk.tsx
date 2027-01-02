'use client';
import { useEffect, useRef } from 'react';
import { audio } from '@/audio/engine';
import { MODE_IDS } from '@/games/core/types';
import { modeKey } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { getDirector, session, useSession } from '@/store/session';
import { control } from '@/village/control';
import { Face } from './Dialog';
import { Names } from './Games';
import { HomeBar, MiniMap } from './Home';
import { useHome } from '@/store/home';
import { Icon, Knot } from './Icon';
import { Purse } from './Shop';
import { RoomButton } from './Room';
import { useNet } from '@/net/online';
import { useT } from './hooks';
import { asset } from '@/url';

/** Left thumb walks, right thumb looks, a quick tap walks there. A mouse looks with a drag and walks with a click. */
export function WalkInput() {
  const walk = useRef<{ id: number; x: number; y: number; t: number; far: boolean } | null>(null),
    look = useRef<{ id: number; x: number; y: number; sx: number; sy: number; t: number } | null>(null),
    pad = useRef<HTMLDivElement>(null),
    nub = useRef<HTMLDivElement>(null),
    box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      control.zoom += Math.max(-0.4, Math.min(0.4, e.deltaY * 0.0011));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', wheel);
      control.clear();
    };
  }, []);
  const R = 62;
  const end = (e: React.PointerEvent, tap: boolean) => {
    const w = walk.current,
      l = look.current;
    if (w?.id === e.pointerId) {
      walk.current = null;
      control.stick.x = control.stick.y = 0;
      pad.current!.style.opacity = '0';
      if (tap && !w.far && e.timeStamp - w.t < 260) getDirector()?.tap(e.clientX, e.clientY);
    }
    if (l?.id === e.pointerId) {
      look.current = null;
      if (tap && Math.hypot(e.clientX - l.sx, e.clientY - l.sy) < 8 && e.timeStamp - l.t < 350)
        getDirector()?.tap(e.clientX, e.clientY);
    }
  };
  return (
    <div
      ref={box}
      data-walk
      className="absolute inset-0 z-10 cursor-grab touch-none select-none active:cursor-grabbing"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        audio.unlock();
        (document.activeElement as HTMLElement | null)?.blur?.();
        e.currentTarget.setPointerCapture(e.pointerId);
        const r = e.currentTarget.getBoundingClientRect();
        if (e.pointerType === 'touch' && e.clientX < r.width * 0.46 && e.clientY > r.height * 0.3 && !walk.current) {
          walk.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, far: false };
          const p = pad.current!;
          p.style.transform = `translate(${e.clientX - 70}px, ${e.clientY - 70}px)`;
          p.style.opacity = '1';
          nub.current!.style.transform = '';
        } else if (!look.current)
          look.current = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: e.timeStamp };
      }}
      onPointerMove={(e) => {
        const w = walk.current,
          l = look.current;
        if (w?.id === e.pointerId) {
          let x = (e.clientX - w.x) / R,
            y = (e.clientY - w.y) / R;
          const d = Math.hypot(x, y);
          if (d > 0.16) w.far = true;
          if (d > 1) {
            x /= d;
            y /= d;
          }
          nub.current!.style.transform = `translate(${x * 38}px, ${y * 38}px)`;
          const k = d < 0.16 ? 0 : 1;
          control.stick.x = x * k;
          control.stick.y = y * k;
        } else if (l?.id === e.pointerId) {
          const s = e.pointerType === 'touch' ? 0.0062 : 0.0048;
          control.look.x += (e.clientX - l.x) * s;
          control.look.y += (e.clientY - l.y) * s * 0.7;
          l.x = e.clientX;
          l.y = e.clientY;
        }
      }}
      onPointerUp={(e) => end(e, true)}
      onPointerCancel={(e) => end(e, false)}
    >
      <div
        ref={pad}
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 grid h-[140px] w-[140px] place-items-center rounded-full border-2 border-white/80 bg-black/25 opacity-0"
      >
        <div ref={nub} className="h-16 w-16 rounded-full border-2 border-white bg-terracotta" />
      </div>
    </div>
  );
}
const Keys = ({ k }: { k: string[] }) => (
  <span className="flex gap-1">
    {k.map((x) => (
      <kbd key={x} className="key">
        {x}
      </kbd>
    ))}
  </span>
);
function Guide() {
  const t = useT(),
    touch = useSession((s) => s.input === 'touch'),
    near = useSession((s) => s.near),
    busy = useHome((s) => !!s.act || !!s.dance || s.shop || s.upstairs),
    to = useSession((s) => s.guide),
    { walked, done } = usePrefs();
  if (near || busy || to || done.length > 1) return null;
  return (
    <div
      role="status"
      className="guide hud-card pointer-events-none flex items-center gap-3 px-4 py-2.5 text-[17px] font-semibold"
    >
      {walked ? (
        <>
          <span aria-hidden className="ring-mark" />
          {t('walk.join')}
        </>
      ) : touch ? (
        <>
          <span aria-hidden className="thumb">
            <span />
          </span>
          {t('walk.touch')}
        </>
      ) : (
        <>
          <Keys k={['W', 'A', 'S', 'D']} />
          {t('walk.keys')}
        </>
      )}
    </div>
  );
}
/** Which way, how far, and how to stop: always on screen while a map point is set. */
function WayCard() {
  const t = useT(),
    to = useSession((s) => s.guide),
    arrow = useRef<HTMLSpanElement>(null),
    metres = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!to) return;
    let id = 0;
    const f = () => {
      const b = getDirector()?.village.bearing();
      if (b) {
        if (arrow.current) arrow.current.style.transform = `rotate(${b.turn.toFixed(2)}rad)`;
        if (metres.current) metres.current.textContent = String(Math.max(1, Math.round(b.left)));
      }
      id = window.setTimeout(f, 90);
    };
    f();
    return () => window.clearTimeout(id);
  }, [to]);
  if (!to) return null;
  return (
    <section className="way hud-card pop" aria-label={t('way.to', { game: t(modeKey(to, 'name')) })}>
      <span ref={arrow} aria-hidden className="way-arrow">
        <svg viewBox="0 0 24 24" width={34} height={34}>
          <path d="M12 2.500 20 20.500l-8-4.500-8 4.500Z" fill="#fff" />
        </svg>
      </span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={asset(`/thumbs/${to}.webp`)} alt="" width={480} height={270} className="way-img" />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[17px] font-bold">{t(modeKey(to, 'name'))}</span>
        <span className="block text-[15px] font-semibold text-soft">
          <span ref={metres}>…</span> {t('way.m')}
        </span>
      </span>
      <button className="tool" aria-label={t('way.now')} title={t('way.now')} onClick={() => session.goTo(to)}>
        <Icon n="foot" size={26} />
      </button>
      <button className="tool" aria-label={t('way.stop')} title={t('way.stop')} onClick={() => session.guide(null)}>
        <Icon n="close" size={26} />
      </button>
    </section>
  );
}
/** Standing in a circle brings up one clear question: play this? */
function Join() {
  const t = useT(),
    near = useSession((s) => s.near),
    touch = useSession((s) => s.input === 'touch');
  const friends = useNet((s) => s.status === 'in' && (s.room?.members.length ?? 0) > 1);
  if (!near) return null;
  const open = (local: boolean, online = false) => session.overlay({ kind: 'setup', mode: near, local, online });
  return (
    <section key={near} aria-label={t(modeKey(near, 'name'))} className="join pop">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={asset(`/thumbs/${near}.webp`)} alt="" width={480} height={270} className="join-img" />
      <div className="join-text">
        <h2>
          <Names mode={near} />
        </h2>
        <p className="mt-0.5 text-[15px] leading-snug">{t(modeKey(near, 'card'))}</p>
      </div>
      <div className="join-btns">
        <button className="btn btn-main btn-xl" onClick={() => open(false, friends)}>
          <Icon n={friends ? 'two' : 'play'} size={26} />
          {t(friends ? 'net.together' : 'walk.play')}
          {!touch && (
            <kbd aria-hidden className="key key-on">
              E
            </kbd>
          )}
        </button>
        <button className="btn btn-two btn-lg" onClick={() => open(!friends)}>
          <Icon n={friends ? 'play' : 'two'} size={24} />
          {t(friends ? 'net.solo' : 'hub.local')}
        </button>
      </div>
    </section>
  );
}
export function Walk() {
  const t = useT(),
    { locale, sound, seats, done, set } = usePrefs(),
    near = useSession((s) => s.near),
    lesson = useSession((s) => ['rules', 'teach', 'shop'].includes(s.overlay?.kind ?? '')),
    stage = useSession((s) => s.stage),
    touch = useSession((s) => s.input === 'touch'),
    pads = usePrefs((s) => s.pads === 'always'),
    sel = useSession((s) => s.selected),
    jump = (e: React.PointerEvent | React.KeyboardEvent) => {
      e.preventDefault();
      audio.unlock();
      control.jump = true;
    };
  return (
    <main className={`village-ui ${lesson ? 'quiet' : ''}`}>
      <div className="village-top">
        <button
          className="tool min-w-0 justify-start gap-2 py-1 pr-3 pl-1.5 text-left"
          aria-label={t('menu.open')}
          onClick={() => session.menu(true)}
        >
          <Knot size={38} />
          <div className="min-w-0 leading-tight max-[420px]:sr-only">
            <span className="block truncate text-[17px] font-bold">{locale === 'km' ? t('app.sub') : 'Khmer Play'}</span>
            <span
              lang={locale === 'km' ? 'en' : 'km'}
              className="block truncate text-[13px] text-soft"
              style={{ lineHeight: 1.5 }}
            >
              {locale === 'km' ? 'Khmer Play: New Year' : 'ល្បែងប្រជាប្រិយខ្មែរ'}
            </span>
          </div>
        </button>
        <nav aria-label={t('nav.menu')} className="flex flex-none items-center gap-1.5">
          <Purse />
          <button
            className="tool px-3 text-[15px] font-bold"
            lang={locale === 'en' ? 'km' : 'en'}
            aria-label={t('nav.language')}
            onClick={() => set({ locale: locale === 'en' ? 'km' : 'en' })}
          >
            {locale === 'en' ? 'ខ្មែរ' : 'EN'}
          </button>
          <button
            className="tool"
            aria-label={sound ? t('nav.soundOff') : t('nav.soundOn')}
            onClick={() => {
              audio.unlock();
              set({ sound: !sound });
            }}
          >
            <Icon n={sound ? 'sound' : 'mute'} size={26} />
          </button>
          <button className="tool" aria-label={t('nav.settings')} onClick={() => session.overlay({ kind: 'settings' })}>
            <Icon n="gear" size={26} />
          </button>
        </nav>
      </div>
      <div className="village-side">
        <MiniMap />
        <button className="tool tool-wide" onClick={() => session.overlay({ kind: 'games', mode: near ?? sel })}>
          <Icon n="grid" size={28} />
          <span className="text-left leading-tight">
            <span className="block text-[17px] font-bold">{t('walk.games')}</span>
            <span className="block text-[13px] font-medium text-soft">
              {t('walk.done', { n: done.length, t: MODE_IDS.length })}
            </span>
          </span>
        </button>
        <RoomButton />
        <button className="tool" aria-label={t('walk.change')} onClick={() => session.overlay({ kind: 'friend' })}>
          <Face id={seats[0].avatar} size={44} />
        </button>
      </div>
      <WayCard />
      {stage === 'ready' && (
        <div className={`village-bottom ${touch || pads ? 'touch' : ''}`}>
          <Guide />
          <Join />
          <HomeBar />
          {(touch || pads) && (
            <button
              className="pad pad-main jump"
              onPointerDown={jump}
              onKeyDown={(e) => {
                if (e.code === 'Space' || e.code === 'Enter') jump(e);
              }}
            >
              <Icon n="up" size={34} />
              <span>{t('pad.jump')}</span>
            </button>
          )}
        </div>
      )}
    </main>
  );
}
