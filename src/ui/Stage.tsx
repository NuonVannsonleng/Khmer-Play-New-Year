'use client';
import { audio } from '@/audio/engine';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { MODES } from '@/games/registry';
import { modeKey } from '@/i18n';
import { Director } from '@/scene/director';
import type { Quality } from '@/scene/lod';
import { firstStep, Pace, stepsFor } from '@/scene/pace';
import { reducedMotion, usePrefs } from '@/store/prefs';
import { directorHooks, getDirector, session, useSession } from '@/store/session';
import { online, useNet } from '@/net/online';
import { CourtInput } from './Court';
import { Icon } from './Icon';
import { WalkInput } from './Walk';
import { useT } from './hooks';
import { asset } from '@/url';

const FIXED: Record<Quality, number> = { high: 2, medium: 1.5, low: 1 };
const PACE = 'khmer-play-pace';
/** Begin where this device ended up last time, or where its graphics chip suggests. */
function pacer(gl: THREE.WebGLRenderer) {
  const c = gl.getContext(),
    info = c.getExtension('WEBGL_debug_renderer_info'),
    gpu = String(c.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : c.RENDERER)),
    steps = stepsFor(window.devicePixelRatio || 1),
    first = firstStep(steps, {
      touch: window.matchMedia('(pointer: coarse)').matches,
      memory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8,
      gpu,
    });
  let at = first;
  try {
    const was = JSON.parse(localStorage.getItem(PACE) ?? 'null') as { gpu: string; at: number; day: number } | null;
    if (was?.gpu === gpu && Date.now() - was.day < 864e5 && was.at > first && was.at < steps.length) at = was.at;
  } catch {
    /* storage off */
  }
  const pace = new Pace(steps, at, first);
  return {
    pace,
    save() {
      try {
        localStorage.setItem(PACE, JSON.stringify({ gpu, at: pace.at, day: Date.now() }));
      } catch {
        /* storage off */
      }
    },
  };
}
export const hasWebGL = () => {
  if (new URLSearchParams(window.location.search).has('nowebgl')) return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
};
/** Bridges React Three Fiber to the plain director. This is the only useFrame in the app. */
function Engine() {
  const { scene, gl, camera, size, setDpr } = useThree(),
    dir = useRef<Director | null>(null),
    theme = usePrefs((s) => s.theme),
    quality = usePrefs((s) => s.quality),
    locale = usePrefs((s) => s.locale),
    done = usePrefs((s) => s.done),
    pacing = useRef<ReturnType<typeof pacer> | null>(null),
    clock = useRef({ owed: 0, stage: '' });
  const pick = (pref: Quality | 'auto') => {
    const step = pref === 'auto' ? pacing.current!.pace.step : { q: pref, dpr: FIXED[pref] };
    setDpr(Math.min(window.devicePixelRatio || 1, step.dpr));
    if (dir.current && dir.current.quality !== step.q) dir.current.setQuality(step.q);
    return step.q;
  };
  useEffect(() => {
    pacing.current = pacer(gl);
    const q = pick(usePrefs.getState().quality);
    const d = new Director(scene, camera as THREE.PerspectiveCamera, gl, { ...directorHooks, reduced: reducedMotion }, q);
    dir.current = d;
    d.resize(size.width, size.height);
    d.world.setNight(usePrefs.getState().theme === 'night', true);
    if (new URLSearchParams(window.location.search).has('debug'))
      Object.assign(window, {
        khmerPlay: {
          pace: pacing.current.pace,
          director: d,
          session,
          store: useSession,
          prefs: usePrefs,
          gl,
          audio,
          net: useNet,
          online,
        },
      });
    const P = usePrefs.getState();
    d.village.relabel(P.locale, P.done);
    d.boot(P.seats[0].avatar, !useSession.getState().cfg)
      .then(async () => {
        if (d.disposed) return;
        session.attach(d);
        const c = useSession.getState().cfg;
        if (c) await session.open(c);
        if (!d.disposed) useSession.setState({ stage: 'ready' });
      })
      .catch((e) => {
        console.error(e);
        if (!d.disposed) useSession.setState({ stage: 'error' });
      });
    const el = gl.domElement,
      lost = (e: Event) => {
        e.preventDefault();
        session.pause();
        useSession.setState({ stage: 'lost' });
      },
      back = () => {
        d.world.restore();
        useSession.setState({ stage: 'ready' });
      };
    el.addEventListener('webglcontextlost', lost);
    el.addEventListener('webglcontextrestored', back);
    return () => {
      el.removeEventListener('webglcontextlost', lost);
      el.removeEventListener('webglcontextrestored', back);
      session.attach(null);
      d.dispose();
      dir.current = null;
    };
    // The director lives exactly as long as the canvas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    dir.current?.resize(size.width, size.height);
  }, [size.width, size.height]);
  useEffect(() => {
    dir.current?.world.setNight(theme === 'night');
  }, [theme]);
  useEffect(() => {
    dir.current?.village.relabel(locale, done);
  }, [locale, done]);
  useEffect(() => {
    if (dir.current) pick(quality); /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [quality]);
  // drawing is done here (priority 1), so that fast screens can skip every other picture on modest devices
  useFrame((state, step) => {
    const d = dir.current,
      c = clock.current;
    if (!d) return;
    const dt = c.owed + step;
    if (d.quality !== 'high' && !d.unlimited && dt < 0.0104) {
      c.owed = dt;
      return;
    }
    c.owed = 0;
    directorHooks.countdown(Math.min(dt, 0.1));
    d.frame(dt);
    state.gl.render(state.scene, state.camera);
    if (quality !== 'auto' || !d.ready || document.hidden) return;
    const p = pacing.current!,
      on = d.top ? 'game' : 'walk';
    if (on !== c.stage) {
      c.stage = on;
      p.pace.rest(1.5);
    }
    if (p.pace.frame(dt * 1000)) {
      pick('auto');
      p.save();
    }
  }, 1);
  return null;
}
function Insets({ full }: { full: boolean }) {
  const size = useRef<HTMLDivElement>(null),
    screen = useSession((s) => s.screen),
    scheme = useSession((s) => s.hud?.scheme),
    status = useSession((s) => s.status),
    rules = useSession((s) => s.overlay?.kind === 'rules'),
    teach = useSession((s) => s.overlay?.kind === 'teach'),
    shop = useSession((s) => s.overlay?.kind === 'shop'),
    stage = useSession((s) => s.stage),
    input = useSession((s) => s.input),
    pads = usePrefs((s) => s.pads);
  useEffect(() => {
    const f = () => {
      const w = window.innerWidth,
        h = window.innerHeight,
        d = getDirector();
      if (!d) return;
      const tall = h > w,
        big = input === 'touch' || pads === 'always';
      if (teach)
        return d.setInsets(
          h <= 480 ? { l: 0, r: Math.min(480, w * 0.6), t: 0, b: 0 } : { l: 0, r: 0, t: 64, b: Math.min(430, h * 0.5) },
        );
      if (shop)
        return d.setInsets(
          tall && w <= 760
            ? { l: 0, r: 0, t: 56, b: h * 0.62 }
            : { l: 0, r: h <= 480 ? Math.min(440, w * 0.56) : 480, t: 0, b: 0 },
        );
      if (!full || (screen === 'hub' && !rules)) return d.setInsets({ l: 0, r: 0, t: 0, b: 0 });
      if (rules)
        return d.setInsets(
          tall && w <= 760
            ? { l: 0, r: 0, t: 0, b: h * 0.62 }
            : { l: 0, r: h <= 480 ? Math.min(440, w * 0.56) : Math.min(480, w), t: 0, b: 0 },
        );
      if (status === 'result')
        return d.setInsets(
          tall && w <= 760 ? { l: 0, r: 0, t: 0, b: h * 0.58 } : { l: 0, r: Math.min(460, w * 0.52), t: 0, b: 0 },
        );
      const lanes = scheme === 'beats' || scheme === 'clap';
      if (h <= 480) return d.setInsets({ l: lanes ? 190 : 0, r: 0, t: 46, b: 14 });
      d.setInsets({ l: lanes && w > 760 ? 260 : 0, r: 0, t: 104, b: lanes && w <= 760 ? 350 : big ? 190 : 120 });
    };
    f();
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, [full, rules, teach, shop, scheme, screen, status, stage, input, pads]);
  return <div ref={size} hidden />;
}
function Loading() {
  return (
    <div className="absolute inset-0 grid place-items-center bg-[#1b232c]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={asset('/brand/logo.webp')}
        alt="Khmer Play: New Year"
        width={720}
        height={685}
        className="max-h-[78%] w-auto max-w-[78%] object-contain"
        fetchPriority="high"
      />
    </div>
  );
}
export default function Stage({ full }: { full: boolean }) {
  const t = useT(),
    stage = useSession((s) => s.stage),
    screen = useSession((s) => s.screen),
    menu = useSession((s) => s.menu),
    selected = useSession((s) => s.selected),
    [key, setKey] = useState(0),
    [gl, setGl] = useState(hasWebGL);
  useEffect(() => {
    if (!gl) useSession.setState({ stage: 'nowebgl' });
  }, [gl, key]);
  const retry = () => {
    useSession.setState({ stage: 'boot' });
    setGl(hasWebGL());
    setKey((k) => k + 1);
  };
  return (
    <div className={`stage ${full ? 'full' : 'h-full'} live`}>
      {gl && (
        <Canvas
          key={key}
          shadows={{ type: THREE.PCFSoftShadowMap }}
          camera={{ fov: 34, near: 0.15, far: 240, manual: true }}
          gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping }}
          role="img"
          aria-label={t(screen === 'hub' ? 'walk.scene' : 'hub.live', { game: t(modeKey(selected, 'name')) })}
        >
          <Engine />
        </Canvas>
      )}
      <Insets full={full} />
      {screen === 'match' ? <CourtInput /> : menu ? null : <WalkInput />}
      {stage === 'boot' && <Loading />}
      {(stage === 'nowebgl' || stage === 'error' || stage === 'lost') && (
        <div role="alert" className="absolute inset-0 z-40 grid place-items-center overflow-y-auto bg-[#1b232c] p-4">
          <div className="max-w-md rounded-2xl border border-line bg-page p-5 text-fg">
            <h2 className="text-xl font-semibold">
              {t(stage === 'nowebgl' ? 'error.webgl' : stage === 'error' ? 'error.load' : 'error.lost')}
            </h2>
            {stage !== 'lost' && (
              <>
                <p className="mt-2">{t(stage === 'nowebgl' ? 'error.webglBody' : 'error.loadBody')}</p>
                <p className="mt-2 text-soft">{t('error.readRules')}</p>
              </>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="btn btn-main" onClick={retry}>
                {t('error.retry')}
              </button>
              <button
                className="btn btn-line"
                onClick={() => session.overlay({ kind: 'rules', mode: selected, variant: MODES[selected].variants[0] })}
              >
                <Icon n="book" size={20} />
                {t('nav.howTo')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
