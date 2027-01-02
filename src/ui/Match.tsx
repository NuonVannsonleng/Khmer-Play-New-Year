'use client';
import { useEffect, useRef, useState } from 'react';
import { audio } from '@/audio/engine';
import { MODE_IDS, type Hud, type Player } from '@/games/core/types';
import { type CopyKey, modeKey } from '@/i18n';
import { badgeKey, usePrefs } from '@/store/prefs';
import { session, useSession } from '@/store/session';
import { Beats } from './Beats';
import { Dialog, Face } from './Dialog';
import { Earned } from './Shop';
import { Icon } from './Icon';
import { Pads } from './Pads';
import { say, useMedia, useT } from './hooks';
import { teamNames, useGroup } from './teams';
import { asset } from '@/url';

const num = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
const TONE = {
  good: 'bg-[#2c6b46] text-white',
  great: 'bg-gold text-ink',
  bad: 'bg-[#5c534a] text-white',
  info: 'bg-indigo text-white',
} as const;
function Seat({ p, i, hud, many }: { p: Player; i: number; hud: Hud; many: boolean }) {
  const t = useT(),
    me = useSession((s) => s.me),
    small = useMedia('(max-width: 480px)'),
    active = hud.turn === i,
    score = num(hud.scores[i] ?? 0);
  return (
    <div
      className={`hud-card relative flex min-w-0 items-center gap-1.5 overflow-hidden py-1 pr-2 pl-1 sm:gap-2 sm:pr-3 ${i % 2 && !many ? 'flex-row-reverse pr-1! pl-2 text-right sm:pl-3' : ''}`}
    >
      {active && <span aria-hidden className="check absolute inset-x-0 top-0 h-[5px]" />}
      <Face id={p.avatar} size={many || small ? 32 : 42} />
      <span className="min-w-0">
        <span
          className={`block truncate text-[15px] leading-snug font-medium ${many ? 'max-w-16' : 'max-w-[76px] max-sm:text-xs sm:max-w-40'}`}
        >
          {me === i ? t('setup.you') : p.displayName}
        </span>
        <span key={score} className="flip block text-[28px] leading-none font-bold tabular-nums max-sm:text-2xl">
          {score}
        </span>
      </span>
    </div>
  );
}
/** One side of a big match, with the faces of the first few. */
function Side({ k, hud, flip }: { k: 0 | 1; hud: Hud; flip?: boolean }) {
  const t = useT(),
    cfg = useSession((s) => s.cfg)!,
    me = useSession((s) => s.me),
    small = useMedia('(max-width: 480px)'),
    list = cfg.players.filter((p) => p.team === k),
    mine = me !== null && cfg.players[me].team === k,
    n = num(hud.teams?.[k] ?? 0);
  return (
    <div
      data-side={k}
      className={`hud-card relative flex min-w-0 items-center gap-2 overflow-hidden py-1 pr-3 pl-1 ${flip ? 'flex-row-reverse pr-1! pl-3 text-right' : ''}`}
    >
      {mine && <span aria-hidden className="check absolute inset-x-0 top-0 h-[5px]" />}
      <span aria-hidden className="flex flex-none -space-x-4">
        {list.slice(0, small ? 1 : 3).map((p) => (
          <Face key={p.id} id={p.avatar} size={small ? 32 : 40} />
        ))}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] leading-snug font-medium max-sm:text-[13px]">
          {t(mine ? 'team.yours' : teamNames(cfg.players)[k])} <span className="text-soft">({list.length})</span>
        </span>
        <span key={n} className="flip block text-[28px] leading-none font-bold tabular-nums max-sm:text-2xl">
          {n}
        </span>
      </span>
    </div>
  );
}
/** Everybody for themselves, too many to show: you, your place, and whoever is in front. */
function Own({ hud }: { hud: Hud }) {
  const t = useT(),
    cfg = useSession((s) => s.cfg)!,
    me = useSession((s) => s.me) ?? 0,
    s = hud.scores,
    place = 1 + s.filter((x) => x > s[me]).length,
    top = s.reduce((a, x, i) => (i !== me && (a < 0 || x > s[a]) ? i : a), -1);
  return (
    <>
      <Seat p={cfg.players[me]} i={me} hud={hud} many />
      <div className="hud-card px-3 py-1 text-center">
        <span className="block text-[13px] leading-snug font-medium">{t('hud.place')}</span>
        <span className="block text-xl leading-none font-bold tabular-nums">
          {place} / {s.length}
        </span>
      </div>
      {top >= 0 && (
        <div className="max-sm:hidden">
          <Seat p={cfg.players[top]} i={top} hud={hud} many />
        </div>
      )}
    </>
  );
}
function Wind({ v }: { v: number }) {
  const t = useT(),
    n = Math.abs(v) < 0.1 ? 0 : Math.abs(v) < 1.2 ? 1 : 2;
  return (
    <span className="flex items-center gap-1 text-[13px]">
      {n > 0 && (
        <span aria-hidden className={v > 0 ? 'rotate-90' : '-rotate-90'}>
          <Icon n="right" size={16} />
        </span>
      )}
      <Icon n="wind" size={17} />
      <span className="max-sm:sr-only">{t(n === 0 ? 'hud.calm' : v > 0 ? 'hud.windNear' : 'hud.windFar')}</span>
      <span aria-hidden className="flex gap-0.5">
        {[1, 2].map((k) => (
          <span key={k} className={`h-2.5 w-1 rounded-sm ${k <= n ? 'bg-terracotta' : 'bg-line'}`} />
        ))}
      </span>
    </span>
  );
}
function Top({ hud }: { hud: Hud }) {
  const t = useT(),
    cfg = useSession((s) => s.cfg)!,
    sides = cfg.players.length > 2 && !!hud.teams,
    many = cfg.players.length > 2 && !sides,
    crowd = many && cfg.players.length > (cfg.online ? 4 : 6),
    group = useGroup(),
    sound = usePrefs((s) => s.sound);
  const info = (
    <div className="hud-card flex flex-col items-center px-3 py-1 text-center max-sm:px-2">
      <span className="text-sm leading-snug font-semibold whitespace-nowrap max-sm:text-[13px]">
        {hud.practice ? t('hud.practice') : hud.rounds > 1 ? t(hud.roundUnit, { n: hud.round, t: hud.rounds }) : t('match.time')}
      </span>
      {hud.time !== null && (
        <span className={`text-xl leading-none font-bold tabular-nums ${hud.time < 5.5 ? 'text-accent' : ''}`}>
          {Math.ceil(hud.time)}
        </span>
      )}
      {hud.hearts !== null && (
        <span className="flex gap-0.5 text-terracotta">
          <span className="sr-only">{t('hud.hearts', { n: hud.hearts })}</span>
          {[0, 1, 2].map((i) => (
            <span key={i} className={i < hud.hearts! ? '[&_svg]:fill-current' : 'opacity-35'}>
              <Icon n="heart" size={19} />
            </span>
          ))}
        </span>
      )}
      {hud.wind !== null && <Wind v={hud.wind} />}
    </div>
  );
  const btns = (
    <div className="flex flex-none gap-1.5">
      <button
        className="icon-btn hud-card hidden sm:inline-grid"
        aria-label={sound ? t('nav.soundOff') : t('nav.soundOn')}
        onClick={() => usePrefs.getState().set({ sound: !sound })}
      >
        <Icon n={sound ? 'sound' : 'mute'} />
      </button>
      <button
        className="icon-btn hud-card hidden sm:inline-grid"
        aria-label={t('nav.howTo')}
        onClick={() => session.overlay({ kind: 'rules', mode: cfg.mode, variant: cfg.variant })}
      >
        <Icon n="book" />
      </button>
      <button className="icon-btn hud-card" aria-label={t('match.pause')} onClick={() => session.pause()}>
        <Icon n="pause" />
      </button>
    </div>
  );
  return (
    <div className="flex items-start justify-between gap-1.5 px-2 pt-2 sm:px-4 sm:pt-3">
      {many ? (
        <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
          {crowd ? <Own hud={hud} /> : cfg.players.map((p, i) => <Seat key={p.id} p={p} i={i} hud={hud} many />)}
          {info}
        </div>
      ) : (
        <>
          {sides ? <Side k={0} hud={hud} /> : <Seat p={cfg.players[0]} i={0} hud={hud} many={false} />}
          <div className="flex flex-col items-center gap-1">
            {info}
            {group && (
              <p className="hud-card px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap tabular-nums" data-group>
                {t(group.names[0])} {group.won[0]} : {group.won[1]} {t(group.names[1])}
              </p>
            )}
          </div>
          <div className="flex min-w-0 items-start gap-1.5">
            {sides && <Side k={1} hud={hud} flip />}
            {!sides && cfg.players[1] && <Seat p={cfg.players[1]} i={1} hud={hud} many={false} />}
            {btns}
          </div>
        </>
      )}
      {many && btns}
    </div>
  );
}
function Meters({ hud }: { hud: Hud }) {
  const t = useT();
  if (!hud.meters.length) return null;
  const C = { good: '#2f7a50', great: '#c49a3a', bad: '#c83e37', info: '#3d6aa3' };
  return (
    <div className="hud-card flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-3 py-1.5">
      {hud.meters.map((m) => (
        <div key={m.k} className="flex items-center gap-2 text-[13px] font-medium">
          <span>{t(m.k)}</span>
          <span
            role="meter"
            aria-label={t(m.k)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(m.v * 100)}
            className="relative h-3 w-24 overflow-hidden rounded-full border border-line bg-[var(--chip)] sm:w-32"
          >
            <span
              className="absolute inset-0 origin-left"
              style={{ background: C[m.tone], transform: `scaleX(${Math.max(0, Math.min(1, m.v))})` }}
            />
            {m.mark !== undefined && <span className="absolute inset-y-0 w-0.5 bg-fg" style={{ left: `${m.mark * 100}%` }} />}
          </span>
        </div>
      ))}
      {typeof hud.extra.mult === 'number' && <span className="text-lg font-bold tabular-nums">×{hud.extra.mult}</span>}
    </div>
  );
}
function Play({ hud }: { hud: Hud }) {
  const t = useT(),
    cfg = useSession((s) => s.cfg)!,
    status = useSession((s) => s.status),
    count = useSession((s) => s.count),
    waiting = useSession((s) => s.waiting),
    short = useMedia('(max-height: 480px)'),
    wide = useMedia('(min-width: 761px)');
  // online: who we are waiting for, or who we are watching
  const other = waiting ?? hud.watching,
    caption =
      other !== undefined
        ? t(waiting !== null ? 'net.waiting' : 'net.watch', { name: cfg.players[other]?.displayName ?? '' })
        : hud.caption
          ? say(t, hud.caption, cfg.players)
          : null;
  const lanes = hud.scheme === 'beats' || hud.scheme === 'clap',
    T = hud.toast,
    [go, setGo] = useState(false),
    prev = useRef(status);
  useEffect(() => {
    if (prev.current === 'countdown' && status === 'active') {
      setGo(true);
      const x = setTimeout(() => setGo(false), 500);
      prev.current = status;
      return () => clearTimeout(x);
    }
    prev.current = status;
  }, [status]);
  const beat = lanes && (
    <div
      className={wide || short ? 'pointer-events-none absolute left-3 w-[230px] max-md:w-[172px]' : 'w-full max-w-sm px-3'}
      style={wide || short ? { top: short ? 70 : '50%', transform: short ? undefined : 'translateY(-46%)' } : undefined}
    >
      <Beats claps={hud.scheme === 'clap'} />
    </div>
  );
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col [&_button]:pointer-events-auto [&_[data-stick]]:pointer-events-auto [&_input]:pointer-events-auto">
      {hud.extra.blind === 1 && hud.enabled && <Blindfold hud={hud} />}
      <Top hud={hud} />
      <div className="relative mt-2 flex flex-col items-center gap-1.5 px-3 text-center">
        {caption && <p className="hud-card max-w-lg px-5 py-2 text-lg leading-snug font-semibold max-sm:text-base">{caption}</p>}
        {hud.target && (
          <p className="hud-card px-3 py-0.5 text-[13px]">
            {t('hud.beat')}: <b className="tabular-nums">{num(hud.target.score)}</b>
          </p>
        )}
        {T && (
          <div key={T.id} className="gone">
            <p className={`pop rounded-2xl px-5 py-2 text-xl font-bold ${TONE[T.tone]}`}>
              {hud.watching !== undefined && `${cfg.players[hud.watching].displayName}: `}
              {say(t, T, cfg.players)}
            </p>
          </div>
        )}
      </div>
      {status === 'countdown' && (
        <p
          className="pop absolute inset-0 grid place-items-center text-[88px] font-bold text-white tabular-nums [text-shadow:0_3px_0_#1f3a5f,0_0_14px_rgb(0_0_0/.45)]"
          key={count}
        >
          {count}
        </p>
      )}
      {go && (
        <p className="pop absolute inset-0 grid place-items-center text-6xl font-bold text-white [text-shadow:0_3px_0_#1f3a5f,0_0_14px_rgb(0_0_0/.45)]">
          {t('count.go')}
        </p>
      )}
      {(wide || short) && beat}
      <div className="mt-auto flex flex-col items-center gap-2 pb-[max(12px,env(safe-area-inset-bottom))]">
        {hud.practice && cfg.practice && (
          <button className="btn btn-line btn-sm" onClick={() => session.skipPractice()}>
            {t('match.skipPractice')}
          </button>
        )}
        {short ? (
          <div className="absolute inset-x-0 bottom-3 flex justify-center">
            <Meters hud={hud} />
          </div>
        ) : (
          <Meters hud={hud} />
        )}
        {!(wide || short) && beat}
        <Pads hud={hud} />
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {caption ?? ''}
      </p>
      <p className="sr-only" role="status" aria-live="polite">
        {T ? say(t, T, cfg.players) : ''}
      </p>
    </div>
  );
}
const TURNED: Record<string, string> = { left: '', right: 'rotate-180', forward: 'rotate-90', back: '-rotate-90' };
/** Folded cloth over your eyes: only shapes come through, so you go by what your friends shout. */
function Blindfold({ hud }: { hud: Hud }) {
  const t = useT(),
    call = String(hud.extra.call ?? '');
  return (
    <div className="blind">
      {call && (
        <div key={hud.toast?.id ?? call} className={`blind-call ${call === 'hit' ? 'blind-hit' : ''}`}>
          {call === 'hit' ? (
            <Icon n="hand" size={120} />
          ) : (
            <span className={TURNED[call]}>
              <Icon n="left" size={130} />
            </span>
          )}
          <strong>{t(call === 'hit' ? 'kaom.hitNow' : (`kaom.${call}` as CopyKey))}</strong>
        </div>
      )}
      <p className="sr-only" aria-live="assertive">
        {call && t(call === 'hit' ? 'kaom.hitNow' : (`kaom.${call}` as CopyKey))}
      </p>
    </div>
  );
}
/** Fully opaque when something must stay private, so nothing behind it can be read. */
function Curtain() {
  const t = useT(),
    h = useSession((s) => s.handoff),
    cfg = useSession((s) => s.cfg),
    b = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    b.current?.focus();
  }, [h]);
  if (!h || !cfg) return null;
  const p = cfg.players[h.to],
    name = p.displayName;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hand-title"
      className={`absolute inset-0 z-30 grid place-items-center p-4 ${h.secret ? 'bg-page' : 'bg-[rgb(17_18_20/0.72)]'}`}
    >
      <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-line bg-page text-center">
        <div aria-hidden className="check h-3" />
        <div className="flex flex-col items-center gap-3 p-6">
          <Face id={p.avatar} size={104} />
          <h2 id="hand-title" className="text-2xl font-bold">
            {t(cfg.online ? 'net.yourGo' : 'handoff.title', { name })}
          </h2>
          <p>{t(h.note)}</p>
          {h.secret && !cfg.online && <p className="text-soft">{t('handoff.private', { name })}</p>}
          <button ref={b} className="btn btn-main mt-2 w-full text-lg" onClick={() => session.acceptHandoff()}>
            {t(cfg.online ? 'net.goNow' : 'handoff.ready', { name })}
          </button>
          <button className="btn btn-quiet btn-sm" onClick={() => session.overlay({ kind: 'confirm', what: 'exit' })}>
            {t('match.exit')}
          </button>
        </div>
      </div>
    </div>
  );
}
function Paused() {
  const t = useT(),
    { hiddenPause, cfg, me } = useSession(),
    rest = cfg?.players.filter((_, i) => i !== me).map((p) => p.displayName),
    crowd = (rest?.length ?? 0) > 1,
    sound = usePrefs((s) => s.sound);
  const row = 'btn btn-line w-full';
  return (
    <Dialog kind="sheet" title={t('match.paused')} onClose={() => session.resume()}>
      {cfg?.online && (
        <p className="mb-3 font-medium">{crowd ? t('net.menuMany') : t('net.menuNote', { name: rest!.join(', ') })}</p>
      )}
      {hiddenPause && <p className="mb-3 text-soft">{t('match.pausedHidden')}</p>}
      <div className="flex flex-col gap-2">
        <button className="btn btn-main w-full text-lg" autoFocus onClick={() => session.resume()}>
          <Icon n="play" size={20} />
          {t('match.resume')}
        </button>
        <button className={row} onClick={() => session.overlay({ kind: 'rules', mode: cfg!.mode, variant: cfg!.variant })}>
          <Icon n="book" size={20} />
          {t('nav.howTo')}
        </button>
        <button className={row} onClick={() => session.overlay({ kind: 'settings' })}>
          <Icon n="gear" size={20} />
          {t('nav.settings')}
        </button>
        <button className={row} onClick={() => usePrefs.getState().set({ sound: !sound })}>
          <Icon n={sound ? 'sound' : 'mute'} size={20} />
          {t(sound ? 'nav.soundOff' : 'nav.soundOn')}
        </button>
        {!cfg?.online && (
          <button className={row} onClick={() => session.overlay({ kind: 'confirm', what: 'restart' })}>
            <Icon n="restart" size={20} />
            {t('match.restart')}
          </button>
        )}
        <button className={row} onClick={() => session.overlay({ kind: 'confirm', what: 'exit' })}>
          <Icon n="exit" size={20} />
          {t('match.exit')}
        </button>
      </div>
    </Dialog>
  );
}
export function Confirm({ what }: { what: 'exit' | 'restart' }) {
  const t = useT();
  return (
    <Dialog kind="sheet" title={t(what === 'exit' ? 'match.exit' : 'match.restart')} onClose={() => session.overlay(null)}>
      <p>{t(what === 'exit' ? 'match.confirmExit' : 'match.confirmRestart')}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <button className="btn btn-main" onClick={() => (what === 'exit' ? session.exit() : session.restart())}>
          {t(what === 'exit' ? 'match.leave' : 'match.restart')}
        </button>
        <button className="btn btn-line" onClick={() => session.overlay(null)}>
          {t('match.stay')}
        </button>
      </div>
    </Dialog>
  );
}
function Results() {
  const t = useT(),
    { outcome: o, cfg, newBest, earned, me, again, hud } = useSession(),
    group = useGroup(),
    h = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    h.current?.focus();
  }, []);
  if (!o || !cfg) return null;
  const P = cfg.players,
    humans = P.filter((p) => p.kind === 'human').length,
    self = me ?? (humans === 1 && P[0].kind === 'human' ? 0 : null),
    w = o.winners[0],
    teams = P.length > 2 && o.side !== undefined,
    names = teamNames(P),
    asked = me !== null && again.includes(me),
    others = P.map((_, i) => i).filter((i) => i !== me && P[i].kind === 'human'),
    missing = others.filter((i) => !again.includes(i)).map((i) => P[i].displayName),
    keen = others.filter((i) => again.includes(i)).map((i) => P[i].displayName);
  const title = o.tie
    ? t('result.draw')
    : teams
      ? self !== null && P[self].team === o.side
        ? t('result.teamWins')
        : t('result.sideWins', { name: t(names[o.side!]) })
      : self !== null
        ? w === self
          ? t('result.youWin')
          : t('result.youLose', { name: P[w]?.displayName ?? '' })
        : t('result.win', { name: P[w]?.displayName ?? '' });
  const order = P.map((_, i) => i).sort(
      (a, b) => Number(o.winners.includes(b)) - Number(o.winners.includes(a)) || o.scores[b] - o.scores[a],
    ),
    row = (i: number) => (
      <li key={i} className="flex items-center gap-3 px-3 py-2.5">
        <Face id={P[i].avatar} size={40} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 font-semibold">
            {P[i].displayName}
            {newBest[i] && <span className="rounded-md bg-gold px-1.5 text-[13px] text-ink">{t('result.newBest')}</span>}
          </span>
          <span className="block text-sm text-soft">{t(o.statKey, o.stats[i])}</span>
        </span>
        <span className="text-right">
          <b className="text-2xl leading-none tabular-nums">{num(o.scores[i])}</b>
          <span className="block text-[13px] text-soft">{t(o.unit)}</span>
        </span>
      </li>
    ),
    next = MODE_IDS[(MODE_IDS.indexOf(cfg.mode) + 1) % MODE_IDS.length];
  return (
    <section
      aria-labelledby="res-title"
      className="result-card absolute z-30 flex flex-col gap-4 overflow-y-auto border border-line bg-page text-fg"
    >
      <div aria-hidden className="check h-3 flex-none" />
      <div className="flex flex-col gap-4 px-5 pb-5">
        <div className="flex items-center gap-4">
          <div className="flex flex-none -space-x-5">
            {(o.tie
              ? [0, 1].map((k) => (teams ? P.findIndex((p) => p.team === k) : o.winners[k]))
              : teams
                ? o.winners.slice(0, 3)
                : [w ?? 0]
            ).map((i) => (
              <Face key={i} id={P[i].avatar} size={76} className="border-2 border-gold!" />
            ))}
          </div>
          <div className="min-w-0">
            <h2 id="res-title" ref={h} tabIndex={-1} className="text-[28px] leading-tight font-bold outline-none">
              {title}
            </h2>
            <p className="text-soft">{t(modeKey(cfg.mode, 'name'))}</p>
          </div>
        </div>
        {group && (
          <div className="rounded-[14px] border-2 border-gold bg-panel p-3 text-center" data-group>
            <p className="text-xl font-bold tabular-nums">
              {t(group.names[0])} {group.won[0]} : {group.won[1]} {t(group.names[1])}
            </p>
            <p className="text-soft">{group.open > 0 ? t('result.pairsOpen', { n: group.open }) : t('result.pairsDone')}</p>
          </div>
        )}
        {(teams ? [o.side === 1 ? 1 : 0, o.side === 1 ? 0 : 1] : [-1]).map((k) => (
          <div key={k}>
            {k >= 0 && (
              <h3 className="mb-1.5 flex items-baseline justify-between px-1 text-lg font-bold">
                {t(names[k])}
                {hud?.teams && <span className="text-2xl tabular-nums">{num(hud.teams[k])}</span>}
              </h3>
            )}
            <ul
              aria-label={k < 0 ? t('result.scores') : t(names[k])}
              className="divide-y divide-line rounded-[14px] border border-line bg-panel"
            >
              {order.filter((i) => k < 0 || P[i].team === k).map(row)}
            </ul>
          </div>
        ))}
        <Earned />
        {earned.map((b) => (
          <p key={b} className="flex items-center gap-2 font-medium">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-gold text-ink">
              <Icon n="badge" size={20} />
            </span>
            {t('result.badge', { name: t(badgeKey(b)) })}
          </p>
        ))}
        <p>
          <b>{t('result.tip')}: </b>
          {t(o.tip)}
        </p>
        <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-col gap-2 border-t border-line bg-page px-5 py-3">
          {me !== null && (asked || keen.length > 0) && (
            <p role="status" className="text-center font-semibold">
              {asked
                ? missing.length > 2
                  ? t('net.againWaitMany', { n: missing.length })
                  : t('net.againWait', { name: missing.join(', ') })
                : keen.length > 2
                  ? t('net.againAskMany', { n: keen.length })
                  : t('net.againAsk', { name: keen.join(', ') })}
            </p>
          )}
          <button className="btn btn-main btn-lg w-full" disabled={asked} onClick={() => session.restart()}>
            <Icon n="restart" size={20} />
            {t('result.again')}
          </button>
          <div className="flex flex-wrap gap-2">
            {me === null && (
              <button className="btn btn-line flex-1" onClick={() => session.next()}>
                {t('result.next', { game: t(modeKey(next, 'name')) })}
              </button>
            )}
            <button className={`btn btn-line ${me === null ? '' : 'flex-1'}`} onClick={() => session.exit()}>
              {t('result.hub')}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
export function Match() {
  const t = useT(),
    status = useSession((s) => s.status),
    hud = useSession((s) => s.hud),
    overlay = useSession((s) => s.overlay),
    demoing = overlay?.kind === 'rules',
    sound = usePrefs((s) => s.sound);
  useEffect(() => {
    audio.mute(!sound);
  }, [sound]);
  const joining = useSession((s) => s.me !== null && s.hud !== null);
  if (demoing) return null;
  return (
    <div className="in-match fixed inset-0 z-[31] pointer-events-none [&>*]:pointer-events-auto">
      {status === 'loading' && (
        <div className="absolute inset-0 grid place-items-center bg-[#1b232c]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={asset('/brand/logo.webp')}
            alt={t(modeKey(useSession.getState().selected, 'name'))}
            className="max-h-[56vh] max-w-[76vw] object-contain"
          />
          {joining && (
            <p role="status" className="absolute inset-x-4 bottom-[max(9vh,24px)] text-center text-lg font-semibold text-white">
              {t('net.getting')}
            </p>
          )}
        </div>
      )}
      {status === 'error' && (
        <div role="alert" className="absolute inset-0 grid place-items-center bg-[#1b232c] p-4">
          <div className="max-w-sm rounded-2xl bg-page p-5">
            <h2 className="text-xl font-semibold">{t('error.load')}</h2>
            <p className="mt-2">{t('error.loadBody')}</p>
            <div className="mt-4 flex gap-2">
              <button className="btn btn-main" onClick={() => session.restart()}>
                {t('error.retry')}
              </button>
              <button className="btn btn-line" onClick={() => session.exit()}>
                {t('result.hub')}
              </button>
            </div>
          </div>
        </div>
      )}
      {hud && status !== 'loading' && status !== 'result' && status !== 'error' && (
        <div className="contents [&>*]:pointer-events-none">
          <Play hud={hud} />
        </div>
      )}
      {status === 'handoff' && <Curtain />}
      {status === 'paused' && !overlay && <Paused />}
      {status === 'result' && <Results />}
    </div>
  );
}
