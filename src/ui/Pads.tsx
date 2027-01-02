'use client';
import { type ReactNode, useRef, useState } from 'react';
import type { CholState } from '@/games/chol-chhoung/sim';
import { DECREES, roles } from '@/games/sdaech-chong/rules';
import type { Btn, Hud } from '@/games/core/types';
import type { CopyKey } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { getDirector, session, useSession } from '@/store/session';
import { Face } from './Dialog';
import { Icon, type IconName } from './Icon';
import { useFrameSync, useMedia, useT } from './hooks';

/** Press and release reach the game with the moment they happened. Works for touch, mouse, and a focused key press. */
export function Pad({
  k,
  label,
  icon,
  hint,
  main,
  big,
  round,
  className = '',
  disabled,
  onSet,
}: {
  k: Btn;
  label: string;
  icon?: IconName;
  hint?: string;
  main?: boolean;
  big?: boolean;
  /** a large round thumb button on touch screens */ round?: boolean;
  className?: string;
  disabled?: boolean;
  onSet?: (on: boolean) => void;
}) {
  const held = useRef(false),
    [on, setOn] = useState(false);
  const go = (down: boolean, at: number) => {
    if (held.current === down) return;
    held.current = down;
    setOn(down);
    if (onSet) onSet(down);
    else session.send({ t: down ? 'down' : 'up', k }, at || undefined);
  };
  return (
    <button
      type="button"
      disabled={disabled}
      data-on={on}
      data-pad={k}
      className={`pad ${main ? 'pad-main' : ''} ${big ? 'pad-big' : ''} ${round ? 'pad-round' : ''} ${className}`}
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.button > 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        go(true, e.timeStamp);
      }}
      onPointerUp={(e) => go(false, e.timeStamp)}
      onPointerCancel={(e) => go(false, e.timeStamp)}
      onLostPointerCapture={(e) => go(false, e.timeStamp)}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
          e.preventDefault();
          go(true, e.timeStamp);
        }
      }}
      onKeyUp={(e) => {
        if (e.code === 'Space' || e.code === 'Enter') go(false, e.timeStamp);
      }}
      onBlur={(e) => go(false, e.timeStamp)}
    >
      {icon && <Icon n={icon} size={big ? 34 : 28} />}
      <span>{label}</span>
      {hint && <kbd aria-hidden>{hint}</kbd>}
    </button>
  );
}
function Stick({ label }: { label: string }) {
  const nub = useRef<HTMLSpanElement>(null),
    id = useRef<number | null>(null);
  const move = (e: React.PointerEvent<HTMLDivElement>, off = false) => {
    const r = e.currentTarget.getBoundingClientRect(),
      m = r.width / 2;
    let x = off ? 0 : (e.clientX - r.left - m) / (m * 0.72),
      y = off ? 0 : (e.clientY - r.top - m) / (m * 0.72);
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    if (l < 0.12) x = y = 0;
    nub.current!.style.transform = `translate(${x * m * 0.5}px, ${y * m * 0.5}px)`;
    session.send({ t: 'axis', x, y });
  };
  return (
    <div
      role="group"
      aria-label={label}
      data-stick
      className="hud-card relative grid h-36 w-36 touch-none place-items-center rounded-full select-none"
      style={{ borderRadius: 999 }}
      onPointerDown={(e) => {
        if (id.current !== null) return;
        id.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => {
        if (id.current === e.pointerId) move(e);
      }}
      onPointerUp={(e) => {
        if (id.current === e.pointerId) {
          id.current = null;
          move(e, true);
        }
      }}
      onPointerCancel={(e) => {
        if (id.current !== e.pointerId) return;
        id.current = null;
        move(e, true);
      }}
      onLostPointerCapture={(e) => {
        if (id.current !== null) {
          id.current = null;
          move(e, true);
        }
      }}
    >
      <span ref={nub} className="grid h-16 w-16 place-items-center rounded-full bg-struct text-page">
        <Icon n="two" size={26} />
      </span>
    </div>
  );
}
const Row = ({ children, wide, aim }: { children: ReactNode; wide?: boolean; aim?: boolean }) => (
  <div
    className={`pad-row ${aim ? 'aim-row' : ''} flex items-end gap-2 ${wide ? 'w-full max-w-[860px] justify-between' : 'justify-center'}`}
  >
    {children}
  </div>
);
/** Power builds while the button is held. The bar reads the simulation directly every frame. */
function PowerBar() {
  const t = useT(),
    bar = useRef<HTMLSpanElement>(null),
    box = useRef<HTMLDivElement>(null);
  useFrameSync(() => {
    const s = getDirector()?.match?.sim.snapshot() as (CholState & { power?: number }) | undefined;
    if (!s || !bar.current) return;
    const p = s.aim ? s.aim.power : (s.power ?? 0);
    bar.current.style.transform = `scaleX(${s.charging ? p : 0})`;
    box.current!.style.opacity = s.charging ? '1' : '0';
  });
  return (
    <div
      ref={box}
      aria-hidden
      className="hud-card pointer-events-none flex items-center gap-2 px-3 py-1.5 text-sm font-medium opacity-0 transition-opacity"
    >
      <span>{t('aim.power')}</span>
      <span className="h-2.5 w-36 overflow-hidden rounded-full bg-[var(--chip)]">
        <span ref={bar} className="block h-full origin-left bg-terracotta" />
      </span>
    </div>
  );
}
/** A no-hold, no-drag way to aim. */
function Sliders({ bos }: { bos: boolean }) {
  const t = useT(),
    [a, setA] = useState(bos ? 0 : 16),
    [p, setP] = useState(55);
  const put = (name: string, v: number) => session.send({ t: 'set', name, v });
  return (
    <div className="hud-card flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1.5 text-sm">
      <label className="flex min-h-11 items-center gap-2">
        {t('aim.angle')}
        <input
          type="range"
          min={bos ? -20 : 4}
          max={bos ? 20 : 48}
          value={a}
          onChange={(e) => {
            const v = Number(e.target.value);
            setA(v);
            put(bos ? 'yaw' : 'elev', bos ? v / 100 : v);
          }}
          className="w-28 accent-terracotta"
        />
      </label>
      <label className="flex min-h-11 items-center gap-2">
        {t('aim.power')}
        <input
          type="range"
          min={5}
          max={100}
          value={p}
          onChange={(e) => setP(Number(e.target.value))}
          className="w-28 accent-terracotta"
        />
      </label>
      <button
        className="btn btn-main btn-sm"
        onClick={() => {
          put('power', p / 100);
          put('throw', 1);
        }}
      >
        {t(bos ? 'pad.flick' : 'pad.throw')}
      </button>
    </div>
  );
}
/** Left and right, side by side under one thumb. */
function Two({ off }: { off: boolean }) {
  const t = useT();
  return (
    <div className="flex gap-2">
      <Pad k="left" disabled={off} icon="left" label={t('pad.left')} hint="A" className="pad-dir" />
      <Pad k="right" disabled={off} icon="right" label={t('pad.right')} hint="D" className="pad-dir" />
    </div>
  );
}
const CHOICE =
  'choice hud-card flex min-h-16 flex-1 flex-col items-center justify-center gap-1.5 px-3 py-3 text-center font-semibold transition-transform active:translate-y-0.5 hover:border-struct';
export function Pads({ hud }: { hud: Hud }) {
  const t = useT(),
    input = useSession((s) => s.input),
    cfg = useSession((s) => s.cfg)!,
    always = usePrefs((s) => s.pads === 'always'),
    narrow = useMedia('(max-width: 600px)'),
    touch = input === 'touch' || always || narrow,
    off = !hud.enabled;
  const s = hud.scheme,
    choose = (i: number) => session.send({ t: 'choose', i });
  const kbd = (i: number) =>
    touch ? null : (
      <kbd aria-hidden className="text-xs font-medium text-soft">
        {i}
      </kbd>
    );
  const look = (
    <Pad
      k="alt"
      disabled={off}
      icon="eye"
      label={t('pad.camera')}
      onSet={(on) => session.send({ t: 'set', name: 'look', v: on ? 1 : 0 })}
    />
  );
  const body = (() => {
    switch (s) {
      case 'aim':
        return (
          <>
            <PowerBar />
            {touch && !off && <p className="hint hud-card px-3 py-1 text-center text-sm">{t('pad.drag')}</p>}
            {always && !off && <Sliders bos={false} />}
            <Row aim>
              <Pad k="down" disabled={off} icon="down" label={t('pad.lower')} hint="S" />
              <Pad k="up" disabled={off} icon="up" label={t('pad.higher')} hint="W" />
              <Pad k="act" main big disabled={off} label={t('pad.holdThrow')} hint="Space" />
              <Pad k="left" disabled={off} icon="left" label={t('pad.laneFar')} hint="A" />
              <Pad k="right" disabled={off} icon="right" label={t('pad.laneNear')} hint="D" />
            </Row>
          </>
        );
      case 'catch':
        return (
          <Row wide={touch}>
            <Two off={off} />
            <Pad k="act" main big round disabled={off} icon="hand" label={t('pad.catch')} hint="Space" />
          </Row>
        );
      case 'throw':
        return (
          <Row wide={touch}>
            <Two off={off} />
            <Pad k="act" main big round disabled={off} icon="up" label={t('pad.throwNow')} hint="Space" />
          </Row>
        );
      case 'dodge':
        return (
          <Row wide={touch}>
            <Pad k="left" big disabled={off} icon="left" label={t('pad.left')} hint="A" />
            <Pad k="right" big disabled={off} icon="right" label={t('pad.right')} hint="D" />
          </Row>
        );
      case 'tug':
        return (
          <Row wide={touch}>
            <Pad k="left" big main disabled={off} icon="left" label={t('pad.pull')} hint="A" />
            <Pad k="right" big main disabled={off} icon="right" label={t('pad.pull')} hint="D" />
          </Row>
        );
      case 'sit':
        return (
          <Row>
            <Pad k="act" main big disabled={off} icon="foot" label={t('pad.chase')} hint="Space" className="pad-wide" />
          </Row>
        );
      case 'circleJump':
        return (
          <Row wide={touch}>
            <Two off={off} />
            <Pad k="act" main big round disabled={off} icon="up" label={t('pad.jump')} hint="Space" />
          </Row>
        );
      case 'guard':
        return (
          <Row>
            <Pad k="act" main big disabled={off} icon="hand" label={t('pad.raise')} hint="Space" className="pad-wide" />
          </Row>
        );
      case 'knock':
        return (
          <Row>
            <Pad k="act" main big disabled={off} icon="hand" label={t('pad.knee')} hint="Space" className="pad-wide" />
          </Row>
        );
      case 'flick':
        return (
          <>
            <PowerBar />
            {touch && !off && <p className="hint hud-card px-3 py-1 text-center text-sm">{t('pad.drag')}</p>}
            {always && !off && <Sliders bos />}
            <div className={touch ? 'flick-pads' : 'contents'}>
              {touch && look}
              <Row wide={touch}>
                <Two off={off} />
                <Pad k="act" main big round disabled={off} icon="up" label={t('pad.holdFlick')} hint="Space" />
                {!touch && look}
              </Row>
            </div>
          </>
        );
      case 'pull':
        return (
          <Row wide={touch}>
            <Pad k="left" big disabled={off} icon="left" label={t('pad.pull')} hint="A" />
            <Pad k="act" main disabled={off} icon="spark" label={t('pad.surge')} hint="Space" />
            <Pad k="right" big disabled={off} icon="right" label={t('pad.pull')} hint="D" />
          </Row>
        );
      case 'circle':
        return (
          <Row wide={touch}>
            <Pad k="alt" big disabled={off} icon="foot" label={t('pad.sneak')} hint="Shift" />
            <Pad k="act" main big disabled={off} icon="hand" label={t('pad.drop')} hint="Space" />
          </Row>
        );
      case 'drop':
      case 'check':
        return (
          <Row>
            <Pad
              k="act"
              main
              big
              disabled={off}
              icon={s === 'drop' ? 'hand' : 'eye'}
              label={t(s === 'drop' ? 'pad.drop' : 'pad.check')}
              hint="Space"
              className="pad-wide"
            />
          </Row>
        );
      case 'sprint':
        return (
          <Row wide={touch}>
            <Pad k="left" big main disabled={off} icon="foot" label={t('pad.left')} hint="A" />
            <Pad k="right" big main disabled={off} icon="foot" label={t('pad.right')} hint="D" />
          </Row>
        );
      case 'hunt':
      case 'snatch':
      case 'stick':
        return touch ? (
          <Row wide>
            <Stick label={t(s === 'stick' ? 'pad.stick' : 'pad.move')} />
            <Pad
              k="act"
              main
              big
              round
              disabled={off}
              icon={s === 'hunt' ? 'foot' : s === 'snatch' ? 'hand' : 'shield'}
              label={t(s === 'hunt' ? 'pad.dash' : s === 'snatch' ? 'pad.grab' : 'pad.block')}
            />
          </Row>
        ) : (
          <Row>
            <span className="hud-card flex min-h-[84px] items-center gap-1.5 px-4 font-semibold">
              {['W', 'A', 'S', 'D'].map((x) => (
                <kbd key={x} className="key">
                  {x}
                </kbd>
              ))}
              <span className="ml-1.5">{t('pad.move')}</span>
            </span>
            <Pad
              k="act"
              main
              big
              disabled={off}
              icon={s === 'hunt' ? 'foot' : s === 'snatch' ? 'hand' : 'shield'}
              label={t(s === 'hunt' ? 'pad.dash' : s === 'snatch' ? 'pad.grab' : 'pad.block')}
              hint="Space"
            />
          </Row>
        );
      case 'jump':
        return (
          <Row>
            <Pad k="act" main big disabled={off} icon="up" label={t('pad.jump')} hint="Space" />
          </Row>
        );
      case 'beats':
        return (
          <Row>
            <Pad k="left" big disabled={off} icon="left" label={t('pad.left')} hint="A" />
            <Pad k="right" big disabled={off} icon="right" label={t('pad.right')} hint="D" />
          </Row>
        );
      case 'clap':
        return (
          <Row>
            <Pad k="act" main big disabled={off} label={t('pad.clap')} hint="Space" />
          </Row>
        );
      case 'echo':
        return (
          <div className="echo-pad grid grid-cols-3 gap-2">
            <span />
            <Pad k="up" disabled={off} icon="up" label={t('pad.up')} />
            <span />
            <Pad k="left" disabled={off} icon="left" label={t('pad.left')} />
            <Pad k="down" disabled={off} icon="down" label={t('pad.down')} />
            <Pad k="right" disabled={off} icon="right" label={t('pad.right')} />
          </div>
        );
      case 'choose': {
        if (off) return null;
        const three = roles(cfg.players).three;
        return (
          <div className="flex w-full max-w-lg gap-2">
            {(hud.choices ?? []).map((c, i) => (
              <button key={c} className={CHOICE} onClick={() => choose(c)}>
                <Face id={three[c]} size={60} />
                <span>{t(`who.${three[c]}` as CopyKey)}</span>
                {kbd(i + 1)}
              </button>
            ))}
          </div>
        );
      }
      case 'decree':
        return off ? null : (
          <div className="flex w-full max-w-xl gap-2">
            {(hud.choices ?? []).map((c, i) => (
              <button key={c} className={CHOICE} onClick={() => choose(i)}>
                <span>{t(DECREES[c])}</span>
                {kbd(i + 1)}
              </button>
            ))}
          </div>
        );
      case 'perform':
        return off ? null : (
          <div className="flex w-full max-w-lg gap-2">
            {(['sdaech.done', 'sdaech.swap', 'sdaech.skip'] as const).map((k, i) => (
              <button key={k} className={CHOICE} onClick={() => choose(i)}>
                {t(k)}
                {kbd(i + 1)}
              </button>
            ))}
          </div>
        );
      case 'vote':
        return off ? null : (
          <div className="flex w-full max-w-lg gap-2">
            {(
              [
                ['sdaech.no', 0],
                ['sdaech.yes', 1],
              ] as const
            ).map(([k, v]) => (
              <button key={k} className={CHOICE} onClick={() => choose(v)}>
                {t(k)}
                {kbd(v + 1)}
              </button>
            ))}
          </div>
        );
      case 'bite':
        return (
          <Row>
            <Pad k="act" main big disabled={off} icon="hand" label={t('pad.bite')} hint="Space" className="pad-wide" />
          </Row>
        );
      case 'dance':
        return (
          <Row wide={touch}>
            <div className="flex gap-2">
              <Pad k="left" disabled={off} icon="left" label={t('pad.slower')} hint="A" className="pad-dir" />
              <Pad k="right" disabled={off} icon="right" label={t('pad.faster')} hint="D" className="pad-dir" />
            </div>
            <Pad k="act" main big round disabled={off} icon="hand" label={t('pad.sitNow')} hint="Space" />
          </Row>
        );
      case 'sip':
      case 'pour':
        return (
          <Row>
            <Pad
              key="hold"
              k="act"
              main
              big
              disabled={off}
              icon="hand"
              label={t(s === 'sip' ? 'pad.sip' : 'pad.pour')}
              hint="Space"
              className="pad-wide"
            />
          </Row>
        );
      case 'tap':
      case 'swap':
        return (
          <Row>
            <Pad
              k="act"
              main
              big
              disabled={off}
              icon="hand"
              label={t(s === 'tap' ? 'pad.tap' : 'pad.swap')}
              hint="Space"
              className="pad-wide"
            />
          </Row>
        );
      case 'hop':
        return (
          <Row wide={touch}>
            <div className="flex gap-2">
              <Pad k="left" disabled={off} icon="left" label={t('pad.leanLeft')} hint="A" className="pad-dir" />
              <Pad k="right" disabled={off} icon="right" label={t('pad.leanRight')} hint="D" className="pad-dir" />
            </div>
            <Pad k="act" main big round disabled={off} icon="up" label={t('pad.hop')} hint="Space" />
          </Row>
        );
      case 'blind':
        return (
          <Row wide={touch}>
            <div className="flex items-end gap-2">
              <Pad k="left" disabled={off} icon="left" label={t('pad.turnLeft')} hint="A" className="pad-dir" />
              <Pad k="up" disabled={off} icon="up" label={t('pad.forward')} hint="W" className="pad-dir" />
              <Pad k="right" disabled={off} icon="right" label={t('pad.turnRight')} hint="D" className="pad-dir" />
            </div>
            <Pad k="act" main big round disabled={off} icon="hand" label={t('pad.hit')} hint="Space" />
          </Row>
        );
      default:
        return null;
    }
  })();
  return (
    <div
      className={`pointer-events-none flex w-full flex-col items-center gap-2 px-3 [&>*]:pointer-events-auto ${touch ? 'touch' : ''}`}
    >
      {body}
    </div>
  );
}
