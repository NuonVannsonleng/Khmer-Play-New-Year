'use client';
import { useEffect, useRef, useState } from 'react';
import { audio } from '@/audio/engine';
import type { GameModeId, VariantId } from '@/games/core/types';
import { MODE_IDS } from '@/games/core/types';
import { CLAPS_SOURCE, MODES } from '@/games/registry';
import { modeKey } from '@/i18n';
import { BADGES, badgeKey, usePrefs } from '@/store/prefs';
import { session, useSession } from '@/store/session';
import { Dialog, Segments, Toggle } from './Dialog';
import { Controls, Steps, variantKey } from './how';
import { Lesson } from './Lesson';
import { Icon } from './Icon';
import { useT } from './hooks';
import { asset } from '@/url';

export function RulesBody({ mode, variant }: { mode: GameModeId; variant: VariantId }) {
  const t = useT(),
    touch = useSession((s) => s.input === 'touch'),
    k = (s: 'scoring' | 'people' | 'arcade' | 'classic' | 'src') => t(modeKey(mode, s, variant)),
    shells = mode === 'kouh-traloak' && (variant === 'claps' || variant === 'classic'),
    src = shells ? CLAPS_SOURCE : MODES[mode].source;
  return (
    <div className="flex flex-col gap-5">
      <Steps mode={mode} variant={variant} />
      <section>
        <h3 className="mb-2 font-semibold">{t('rules.controls')}</h3>
        <Controls mode={mode} variant={variant} touch={touch} />
      </section>
      {variant === 'main' && (
        <section>
          <h3 className="font-semibold">{t('rules.scoring')}</h3>
          <p className="mt-1">{k('scoring')}</p>
        </section>
      )}
      <section className="rounded-2xl border border-line bg-panel p-4">
        <h3 className="font-semibold">{t('rules.people')}</h3>
        <p className="mt-1">{k('people')}</p>
        <p className="mt-2 text-sm text-soft">{t('rules.varies')}</p>
        {src ? (
          <a
            className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-struct underline underline-offset-4"
            href={src}
            target="_blank"
            rel="noreferrer"
          >
            {t('rules.source', { name: k('src') })}
          </a>
        ) : (
          <p className="mt-2 text-sm font-medium">{k('src')}</p>
        )}
      </section>
      <section className="rounded-2xl border border-line p-4">
        <h3 className="font-semibold">{t('rules.arcade')}</h3>
        <p className="mt-1">{k(variant === 'classic' ? 'classic' : 'arcade')}</p>
      </section>
    </div>
  );
}
/** The court behind this panel keeps running a live demonstration while the match stays frozen. */
export function Rules({ mode, variant }: { mode: GameModeId; variant: VariantId }) {
  const t = useT(),
    inMatch = useSession((s) => s.screen === 'match'),
    show = (m: GameModeId, v: VariantId) => session.overlay({ kind: 'rules', mode: m, variant: v });
  return (
    <Dialog clear title={t('rules.title')} onClose={() => session.overlay(null)}>
      <div className="flex flex-col gap-5">
        {!inMatch && (
          <label className="block">
            <span className="sr-only">{t('hub.choose')}</span>
            <select
              value={mode}
              onChange={(e) => show(e.target.value as GameModeId, MODES[e.target.value as GameModeId].variants[0])}
              className="h-12 w-full rounded-xl border border-line bg-panel px-3 text-lg font-semibold"
            >
              {MODE_IDS.map((m) => (
                <option key={m} value={m}>
                  {t(modeKey(m, 'name'))}
                </option>
              ))}
            </select>
          </label>
        )}
        {inMatch && <p className="text-xl font-bold">{t(modeKey(mode, 'name'))}</p>}
        <Lesson key={`${mode}:${variant}`} mode={mode} variant={variant} />
        {!inMatch && MODES[mode].variants.length > 1 && (
          <Segments<VariantId>
            name="rv"
            label={t('setup.variant')}
            value={variant}
            options={MODES[mode].variants.map((v) => ({ v, label: t(variantKey(mode, v)) }))}
            onChange={(v) => show(mode, v)}
          />
        )}
        <RulesBody mode={mode} variant={variant} />
      </div>
    </Dialog>
  );
}
function Calibrate() {
  const t = useT(),
    { offsetMs, set } = usePrefs(),
    [left, setLeft] = useState(0),
    times = useRef<number[]>([]),
    beats = useRef<number[]>([]),
    timer = useRef<ReturnType<typeof setInterval>>(undefined),
    [dot, setDot] = useState(false);
  useEffect(() => () => clearInterval(timer.current), []);
  const begin = () => {
    audio.unlock();
    clearInterval(timer.current);
    times.current = [];
    beats.current = [];
    setLeft(8);
    const step = 600;
    const t0 = performance.now() + step;
    let n = 0;
    timer.current = setInterval(() => {
      const now = performance.now(),
        due = t0 + n * step;
      if (now < due - 60) return;
      n++;
      beats.current.push(due);
      const a = audio.now;
      audio.shell(0, a === null ? {} : { at: a + Math.max(0, (due - now) / 1000) });
      setTimeout(
        () => {
          setDot(true);
          setTimeout(() => setDot(false), 110);
        },
        Math.max(0, due - performance.now()),
      );
      if (n > 40) clearInterval(timer.current);
    }, 25);
  };
  const tap = (at: number) => {
    if (!left) return;
    const b = beats.current.reduce((x, y) => (Math.abs(y - at) < Math.abs(x - at) ? y : x), Infinity);
    if (!Number.isFinite(b) || Math.abs(at - b) > 290) return;
    times.current.push(at - b);
    const r = 8 - times.current.length;
    setLeft(r);
    if (r === 0) {
      clearInterval(timer.current);
      const s = [...times.current].sort((x, y) => x - y).slice(1, 7);
      set({ offsetMs: Math.round(Math.max(-60, Math.min(300, s.reduce((x, y) => x + y, 0) / s.length))) });
    }
  };
  return (
    <section>
      <h3 className="font-medium">{t('settings.calibrate')}</h3>
      <p className="text-sm text-soft">{t('settings.calibrateNote')}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {left > 0 ? (
          <button
            className="btn btn-main min-h-16 min-w-32"
            onPointerDown={(e) => tap(e.timeStamp)}
            onKeyDown={(e) => {
              if (!e.repeat && (e.code === 'Space' || e.code === 'Enter')) {
                e.preventDefault();
                tap(e.timeStamp);
              }
            }}
          >
            <span aria-hidden className={`h-4 w-4 rounded-full border-2 border-white ${dot ? 'bg-white' : ''}`} />
            {t('settings.calTap')}
          </button>
        ) : (
          <button className="btn btn-line" onClick={begin}>
            {t('settings.calStart')}
          </button>
        )}
        <span aria-live="polite" className="text-sm">
          {left > 0 ? t('settings.calLeft', { n: left }) : t('settings.calValue', { n: offsetMs })}
        </span>
        {offsetMs !== 0 && left === 0 && (
          <button className="btn btn-quiet btn-sm" onClick={() => set({ offsetMs: 0 })}>
            {t('settings.calReset')}
          </button>
        )}
      </div>
    </section>
  );
}
export function Settings() {
  const t = useT(),
    p = usePrefs(),
    [ask, setAsk] = useState(false),
    [wiped, setWiped] = useState(false);
  return (
    <Dialog title={t('settings.title')} onClose={() => session.overlay(null)}>
      <div className="flex flex-col gap-6">
        <Toggle
          label={t('settings.sound')}
          on={p.sound}
          onChange={(sound) => {
            audio.unlock();
            p.set({ sound });
          }}
        />
        {(['effects', 'voice', 'ambience'] as const).map((b) => (
          <label key={b} className="flex min-h-12 items-center justify-between gap-4 font-medium">
            {t(`settings.${b}`)}
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(p.levels[b] * 100)}
              disabled={!p.sound}
              onChange={(e) => p.set({ levels: { ...p.levels, [b]: Number(e.target.value) / 100 } })}
              onPointerUp={() => {
                audio.unlock();
                if (b === 'effects') audio.shell(0);
                if (b === 'voice') void audio.say(asset('/voice/newyear-3.mp3'));
              }}
              className="h-12 w-44 accent-terracotta"
            />
          </label>
        ))}
        <Segments
          name="theme"
          label={t('settings.theme')}
          value={p.theme}
          options={[
            { v: 'day', label: t('settings.day') },
            { v: 'night', label: t('settings.night') },
          ]}
          onChange={(theme) => p.set({ theme })}
        />
        <Segments
          name="motion"
          label={t('settings.motion')}
          value={p.motion}
          options={[
            { v: 'auto', label: t('settings.motionAuto') },
            { v: 'full', label: t('settings.motionFull') },
            { v: 'less', label: t('settings.motionLess') },
          ]}
          onChange={(motion) => p.set({ motion })}
        />
        <Segments
          name="quality"
          label={t('settings.quality')}
          value={p.quality}
          options={[
            { v: 'auto', label: t('settings.qualityAuto') },
            { v: 'high', label: t('settings.qualityHigh') },
            { v: 'medium', label: t('settings.qualityMedium') },
            { v: 'low', label: t('settings.qualityLow') },
          ]}
          onChange={(quality) => p.set({ quality })}
        />
        <Segments
          name="pads"
          label={t('settings.pads')}
          value={p.pads}
          options={[
            { v: 'auto', label: t('settings.padsAuto') },
            { v: 'always', label: t('settings.padsAlways') },
          ]}
          onChange={(pads) => p.set({ pads })}
        />
        <Calibrate />
        <button className="btn btn-line self-start" onClick={() => session.overlay({ kind: 'badges' })}>
          <Icon n="badge" size={20} />
          {t('nav.badges')}
        </button>
        <section className="border-t border-line pt-5">
          {ask ? (
            <div>
              <p>{t('settings.resetAsk')}</p>
              <div className="mt-3 flex gap-2">
                <button
                  className="btn btn-main"
                  onClick={() => {
                    p.wipe();
                    setAsk(false);
                    setWiped(true);
                  }}
                >
                  {t('settings.resetDo')}
                </button>
                <button className="btn btn-line" onClick={() => setAsk(false)}>
                  {t('pad.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <button
              className="btn btn-quiet -ml-3"
              onClick={() => {
                setWiped(false);
                setAsk(true);
              }}
            >
              {t('settings.reset')}
            </button>
          )}
          <p role="status" className="text-sm">
            {wiped ? t('settings.resetDone') : ''}
          </p>
          {!p.persistent && <p className="mt-2 text-sm text-soft">{t('settings.noStore')}</p>}
          <p className="mt-3 text-sm text-soft">{t('settings.draft')}</p>
          <p className="mt-2 text-sm text-soft">{t('lesson.credit')}</p>
          <p className="mt-2 text-sm text-soft">{t('teach.credit')}</p>
        </section>
      </div>
    </Dialog>
  );
}
/** A saved record in the unit its game is scored in. */
function bestText(m: GameModeId, v: VariantId, n: number) {
  if (m === 'chab-kon-khlaeng') return `${(n / 100).toFixed(1)} s`;
  if (m === 'kouh-traloak' && v === 'race') return `${((10000 - n) / 100).toFixed(1)} s`;
  if (m === 'kouh-traloak' && v === 'classic') return `${n}%`;
  if (m === 'teanh-proat') return <Icon n="check" />;
  return n;
}
export function Badges() {
  const t = useT(),
    { badges, best } = usePrefs(),
    rows = Object.entries(best)
      .map(([k, v]) => {
        const [m, variant, d, a] = k.split(':');
        return { m: m as GameModeId, variant, d, a, v };
      })
      .filter((r) => MODE_IDS.includes(r.m) && MODES[r.m].variants.includes(r.variant as VariantId));
  return (
    <Dialog title={t('badges.title')} onClose={() => session.overlay(null)}>
      <p className="text-soft">{t('badges.count', { n: badges.length, t: BADGES.length })}</p>
      <ul className="mt-4 flex flex-col gap-2">
        {BADGES.map((b) => {
          const on = badges.includes(b);
          return (
            <li
              key={b}
              className={`flex items-center gap-3 rounded-[14px] border p-3 ${on ? 'border-gold bg-panel' : 'border-line'}`}
            >
              <span
                className={`grid h-11 w-11 flex-none place-items-center rounded-full ${on ? 'bg-gold text-ink' : 'bg-[var(--chip)] text-soft'}`}
              >
                <Icon n={on ? 'badge' : 'lock'} />
              </span>
              <span>
                <span className="block font-semibold">{t(badgeKey(b))}</span>
                <span className="block text-sm text-soft">{t(badgeKey(b, true))}</span>
                <span className="sr-only">{on ? t('badges.earned') : t('badges.locked')}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <h3 className="mt-8 font-semibold">{t('badges.records')}</h3>
      {rows.length ? (
        <ul className="mt-2 divide-y divide-line">
          {rows.map((r) => (
            <li key={`${r.m}${r.variant}${r.d}${r.a}`} className="flex items-center justify-between gap-3 py-2.5">
              <span>
                {t(modeKey(r.m, 'name'))}
                {`, ${t(variantKey(r.m, r.variant as VariantId))}`}
                <span className="block text-sm text-soft">
                  {t(`skill.${r.d}` as 'skill.easy')}
                  {r.a === 'assist' && `, ${t('setup.assist')}`}
                </span>
              </span>
              <span className="text-lg font-semibold tabular-nums">{bestText(r.m, r.variant as VariantId, r.v)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-soft">{t('badges.none')}</p>
      )}
    </Dialog>
  );
}
