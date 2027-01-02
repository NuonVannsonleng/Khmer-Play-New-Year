'use client';
import { useEffect, useRef, useState } from 'react';
import type { GameModeId } from '@/games/core/types';
import type { CopyKey } from '@/i18n';
import type { GoodId } from '@/shop/goods';
import { usePrefs } from '@/store/prefs';
import { useHome } from '@/store/home';
import { type Spoken, VOICES } from '@/tutorial/voices';
import { audio } from '@/audio/engine';
import { getDirector, session, useSession } from '@/store/session';
import { ITEM_KINDS, KIT_KINDS } from '@/village/house';
import { BRIDGES, PATHS, PLACE_LIST, RIVER, riverAt } from '@/village/map';
import { asset } from '@/url';
import { Dialog } from './Dialog';
import { Names } from './Games';
import { Icon } from './Icon';
import { useT } from './hooks';

/** What you can do right where you stand: sit, light the lamp, light incense, move the furniture. */
export function HomeBar() {
  const t = useT(),
    h = useHome(),
    touch = useSession((s) => s.input === 'touch'),
    near = useSession((s) => s.near),
    owned = usePrefs((s) => s.purse.owned),
    village = () => getDirector()?.village,
    km = usePrefs((s) => s.locale) === 'km',
    [wish, setWish] = useState(0),
    [said, setSaid] = useState<Spoken | null>(null);
  useEffect(() => {
    if (!h.wish) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWish(h.wish);
    let live = true;
    // a person tells what is on the table, and what families pray for
    void (async () => {
      await new Promise((r) => window.setTimeout(r, 2600));
      for (const v of VOICES.altar.slice(1, 3)) {
        if (!live || useHome.getState().act !== 'home.incense') break;
        setSaid(v);
        const from = performance.now();
        await audio.say(asset(`/voice/${v.file}.mp3`));
        const left = v.sec * 1000 - (performance.now() - from);
        if (live && left > 200) await new Promise((r) => window.setTimeout(r, left));
      }
      if (!live) return;
      setSaid(null);
      setWish(0);
    })();
    return () => {
      live = false;
      setSaid(null);
      audio.hush();
    };
  }, [h.wish]);
  // the story belongs to the table: walk away and it stops
  const away = !!said && h.act !== 'home.incense';
  useEffect(() => {
    if (!away) return;
    audio.hush();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWish(0);
  }, [away]);
  if (near) return null;
  return (
    <>
      {wish > 0 && !away && (
        <p role="status" className="wish pop">
          <strong>{t('home.happy')}</strong>
          <span>{said ? (km ? said.km : said.en) : t('home.wish')}</span>
        </p>
      )}
      {h.arranging && !h.held && (
        <section className="shelf hud-card pop" aria-label={t('home.arrange')}>
          <p className="px-1 text-[15px] font-semibold">{t(h.full ? 'home.full' : 'home.pick')}</p>
          <div className="shelf-row">
            {ITEM_KINDS.filter((k) => (KIT_KINDS as readonly string[]).includes(k) || owned.includes(`home-${k}` as GoodId)).map(
              (k) => (
                <button key={k} className="shelf-item" disabled={h.full} onClick={() => village()?.home.take(k)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={asset((KIT_KINDS as readonly string[]).includes(k) ? `/items/${k}.webp` : `/goods/home-${k}.webp`)}
                    alt=""
                    width={96}
                    height={96}
                  />
                  <span>{t(`item.${k}` as CopyKey)}</span>
                </button>
              ),
            )}
          </div>
        </section>
      )}
      {h.shop && !h.act && !h.dance && (
        <div className="home-btns">
          <button data-act className="btn btn-main btn-xl" onClick={() => village()?.act()}>
            <Icon n="bag" size={26} />
            {t('shop.enter')}
            {!touch && (
              <kbd aria-hidden className="key key-on">
                E
              </kbd>
            )}
          </button>
        </div>
      )}
      {h.dance && !h.act && !h.upstairs && (
        <div className="home-btns">
          <button data-act className="btn btn-main btn-xl" onClick={() => village()?.dance()}>
            <Icon n="dance" size={26} />
            {t(h.dance === 'on' ? 'dance.stop' : 'dance.join')}
            {!touch && (
              <kbd aria-hidden className="key key-on">
                E
              </kbd>
            )}
          </button>
        </div>
      )}
      {(h.act || h.upstairs) && (
        <div className="home-btns">
          {h.act && (
            <button
              data-act
              className="btn btn-main btn-xl"
              disabled={h.act === 'home.put' && !h.ok}
              onClick={() => village()?.act()}
            >
              <Icon n={h.act === 'home.incense' ? 'flame' : h.act === 'home.put' ? 'down' : 'hand'} size={26} />
              {t(h.act === 'home.put' && !h.ok ? 'home.no' : h.act)}
              {!touch && (
                <kbd aria-hidden className="key key-on">
                  E
                </kbd>
              )}
            </button>
          )}
          {h.held && (
            <>
              <button data-turn className="btn btn-two btn-lg" onClick={() => village()?.home.turn()}>
                <Icon n="restart" size={24} />
                {t('home.turn')}
                {!touch && (
                  <kbd aria-hidden className="key">
                    R
                  </kbd>
                )}
              </button>
              <button className="btn btn-line btn-lg" onClick={() => village()?.home.away()}>
                {t('home.away')}
              </button>
            </>
          )}
          {h.upstairs && !h.held && h.act !== 'home.stand' && (
            <button className="btn btn-two btn-lg" onClick={() => village()?.home.arrange(!h.arranging)}>
              <Icon n={h.arranging ? 'check' : 'sofa'} size={24} />
              {t(h.arranging ? 'home.done' : 'home.arrange')}
            </button>
          )}
        </div>
      )}
    </>
  );
}

const V = { x: -85, z: -62, w: 182, h: 132 };
/** the river, from one side of the drawing to the other */
const WATER = Array.from({ length: 47 }, (_, i) => `${V.x + i * 4},${riverAt(V.x + i * 4).toFixed(1)}`).join(' ');
/** The village drawn from above, from the same numbers the 3D one is built with. */
function Drawing({ me, line }: { me: React.RefObject<SVGGElement | null>; line: React.RefObject<SVGPolylineElement | null> }) {
  const to = useSession((s) => s.guide),
    goal = PLACE_LIST.find((p) => p.mode === to);
  return (
    <svg viewBox={`${V.x} ${V.z} ${V.w} ${V.h}`} className="absolute inset-0 h-full w-full" aria-hidden>
      <rect x={V.x} y={V.z} width={V.w} height={V.h} fill="#a9c98b" />
      <polyline points={WATER} fill="none" stroke="#6fb2cf" strokeWidth={RIVER.half * 2} />
      {PATHS.map((p, i) => (
        <polyline
          key={i}
          points={p.map((q) => q.join(',')).join(' ')}
          fill="none"
          stroke="#e7cfa2"
          strokeWidth={2.6}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))}
      {PLACE_LIST.map((p) => (
        <ellipse
          key={p.id}
          cx={p.x}
          cy={p.z}
          rx={p.rx * 0.8}
          ry={p.rz * 0.8}
          fill={p.floor === 'grass' ? '#8fbf74' : '#ecd9b0'}
        />
      ))}
      {BRIDGES.map((x) => (
        <rect key={x} x={x - 1.6} y={riverAt(x) - RIVER.half - 1} width={3.2} height={RIVER.half * 2 + 2} fill="#8a5a33" />
      ))}
      <polyline
        ref={line}
        fill="none"
        stroke="#c83e37"
        strokeWidth={2.4}
        strokeDasharray="4.5 3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {goal && <circle cx={goal.x} cy={goal.z} r={6} fill="#c83e37" stroke="#fff" strokeWidth={2} />}
      <g ref={me}>
        <path d="M0 5.5 4.200 -4 0 -1.700 -4.200 -4Z" fill="#c83e37" stroke="#fff" strokeWidth={1.3} strokeLinejoin="round" />
      </g>
    </svg>
  );
}
/** keeps the red arrow where you are, and the way still to walk in front of it */
function useMe() {
  const me = useRef<SVGGElement>(null),
    line = useRef<SVGPolylineElement>(null);
  useEffect(() => {
    let id = 0;
    const f = () => {
      const w = getDirector()?.village.walker;
      if (w && me.current)
        me.current.setAttribute(
          'transform',
          `translate(${w.x.toFixed(1)} ${w.z.toFixed(1)}) rotate(${((-w.yaw * 180) / Math.PI).toFixed(0)})`,
        );
      const way = getDirector()?.village.point.way;
      line.current?.setAttribute(
        'points',
        way && w
          ? [[w.x, w.z], ...way.points.slice(way.at + 1)].map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
          : '',
      );
      id = window.setTimeout(f, 120);
    };
    f();
    return () => window.clearTimeout(id);
  }, []);
  return { me, line };
}
export function MiniMap() {
  const t = useT(),
    at = useMe();
  return (
    <button className="mini" aria-label={t('map.open')} onClick={() => session.overlay({ kind: 'map' })}>
      <Drawing {...at} />
    </button>
  );
}
/** The whole village. Press a picture, then go. */
export function VillageMap() {
  const t = useT(),
    at = useMe(),
    near = useSession((s) => s.near),
    last = useSession((s) => s.selected),
    done = usePrefs((s) => s.done),
    [sel, setSel] = useState<GameModeId>(near ?? last),
    place = PLACE_LIST.find((p) => p.mode === sel)!;
  return (
    <Dialog kind="sheet" wide title={t('map.title')} onClose={() => session.overlay(null)}>
      <div className="map">
        <Drawing {...at} />
        {PLACE_LIST.map((p) => (
          <button
            key={p.id}
            aria-pressed={sel === p.mode}
            aria-label={t(`place.${p.id}` as CopyKey)}
            className={`map-pin ${sel === p.mode ? 'map-pin-on' : ''}`}
            style={{ left: `${((p.x - V.x) / V.w) * 100}%`, top: `${((p.z - V.z) / V.h) * 100}%` }}
            onClick={() => setSel(p.mode)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={asset(`/thumbs/${p.mode}.webp`)} alt="" width={480} height={270} />
            <span className="map-name">{t(`place.${p.id}` as CopyKey)}</span>
            {done.includes(p.mode) && (
              <span className="map-done">
                <Icon n="check" size={14} />
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-soft">{t(`place.${place.id}` as CopyKey)}</p>
          <Names mode={sel} />
        </div>
        <div className="flex flex-wrap gap-2 max-sm:w-full">
          <button className="btn btn-main btn-xl max-sm:w-full" onClick={() => session.guide(sel)}>
            <Icon n="pin" size={26} />
            {t('way.show')}
          </button>
          <button className="btn btn-line btn-lg max-sm:w-full" onClick={() => session.goTo(sel)}>
            <Icon n="foot" size={24} />
            {t('way.now')}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
