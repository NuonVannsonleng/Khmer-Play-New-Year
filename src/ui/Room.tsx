'use client';
import { useEffect, useRef, useState } from 'react';
import { type CopyKey, modeKey } from '@/i18n';
import { online, roomLink, useNet } from '@/net/online';
import { codeFrom, type Invite, MAX_PEOPLE } from '@/net/room';
import { usePrefs } from '@/store/prefs';
import { session, useSession } from '@/store/session';
import { Dialog, Face } from './Dialog';
import { variantKey } from './how';
import { Icon } from './Icon';
import { useT } from './hooks';

function NameBox() {
  const t = useT(),
    { seats, set } = usePrefs(),
    [v, setV] = useState(seats[0].name);
  const keep = () => {
    const name = v.trim().slice(0, 16);
    if (name === seats[0].name) return;
    set({ seats: [{ ...seats[0], name }, ...seats.slice(1)] });
    online.me();
  };
  return (
    <div className="flex items-center gap-3">
      <Face id={seats[0].avatar} size={60} />
      <label className="min-w-0 flex-1 font-medium">
        {t('net.name')}
        <input
          value={v}
          maxLength={16}
          autoComplete="nickname"
          placeholder={t(`who.${seats[0].avatar}` as CopyKey)}
          onChange={(e) => setV(e.target.value)}
          onBlur={keep}
          className="mt-1 block h-13 w-full rounded-xl border border-line bg-panel px-3 text-lg"
        />
      </label>
    </div>
  );
}
/** The share sheet on phones, a copied link everywhere else. */
function Share({ code }: { code: string }) {
  const t = useT(),
    [done, setDone] = useState(false),
    box = useRef<HTMLInputElement>(null),
    link = roomLink(code),
    sheet = typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      box.current?.select();
      if (!document.execCommand('copy')) return;
    }
    setDone(true);
    setTimeout(() => setDone(false), 2500);
  };
  const share = async () => {
    try {
      await navigator.share({ title: t('app.title'), text: t('net.shareText'), url: link });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') void copy();
    }
  };
  return (
    <div className="flex flex-col gap-2">
      {sheet && (
        <button className="btn btn-main btn-xl w-full" onClick={() => void share()}>
          {t('net.share')}
        </button>
      )}
      <button className={`btn ${sheet ? 'btn-line btn-lg' : 'btn-main btn-xl'} w-full`} onClick={() => void copy()}>
        {done && <Icon n="check" size={24} />}
        <span role="status">{t(done ? 'net.copied' : 'net.copy')}</span>
      </button>
      <input
        ref={box}
        readOnly
        value={link}
        aria-label={t('net.copy')}
        onFocus={(e) => e.target.select()}
        className="h-11 w-full rounded-lg border border-line bg-panel px-3 text-[15px] text-soft"
      />
    </div>
  );
}
const Code = ({ code }: { code: string }) => (
  <p className="room-code" translate="no" aria-label={[...code].join(' ')}>
    {[...code].map((c, i) => (
      <span key={i} aria-hidden>
        {c}
      </span>
    ))}
  </p>
);
export function RoomPanel({ code: given }: { code?: string }) {
  const t = useT(),
    n = useNet(),
    [txt, setTxt] = useState(given ?? ''),
    [bad, setBad] = useState(false),
    close = () => session.overlay(null);
  const join = () => {
    const c = codeFrom(txt);
    if (!c) setBad(true);
    else online.join(c);
  };
  let body;
  if (n.status === 'off')
    body = (
      <>
        <NameBox />
        {!given && (
          <div>
            <button className="btn btn-main btn-xl w-full" onClick={() => online.make()}>
              <Icon n="plus" size={26} />
              {t('net.make')}
            </button>
            <p className="mt-2 text-center text-soft">{t('net.makeNote')}</p>
          </div>
        )}
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            join();
          }}
        >
          {!given && <h3 className="border-t border-line pt-4 font-semibold">{t('net.or')}</h3>}
          <div className={given ? 'flex flex-col gap-3' : 'flex gap-2'}>
            <input
              aria-label={t('net.code')}
              placeholder={t('net.code')}
              value={txt}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => {
                setTxt(e.target.value);
                setBad(false);
              }}
              className={`h-16 min-w-0 flex-1 rounded-xl border-2 border-line bg-panel px-3 text-center text-2xl font-bold uppercase placeholder:text-base placeholder:font-medium placeholder:normal-case ${given ? 'flex-none' : ''}`}
            />
            <button type="submit" className={`btn ${given ? 'btn-main' : 'btn-two'} btn-xl ${given ? 'w-full' : 'flex-none'}`}>
              {t('net.join')}
            </button>
          </div>
          {bad && (
            <p role="alert" className="font-medium text-accent">
              {t('net.badCode')}
            </p>
          )}
        </form>
        <p className="text-[15px] text-soft">{t('net.privacy')}</p>
      </>
    );
  else if (n.status !== 'in')
    body = (
      <div className="flex flex-col items-center gap-4 py-2 text-center">
        <span aria-hidden className="thumb">
          <span />
        </span>
        <p role="status" className="text-xl font-bold">
          {t(n.host ? 'net.opening' : 'net.joining')}
        </p>
        <Code code={n.code} />
        {n.trouble && (
          <p role="alert" className="rounded-xl border border-line bg-panel p-3 text-left">
            {t(`net.${n.trouble}`)}
          </p>
        )}
        <button className="btn btn-line btn-lg w-full" onClick={() => online.leave()}>
          {t('net.stop')}
        </button>
      </div>
    );
  else
    body = (
      <>
        <div className="flex flex-col gap-3 text-center">
          <p className="text-lg font-semibold">{t('net.invite')}</p>
          <Code code={n.code} />
          <Share code={n.code} />
        </div>
        <div>
          <h3 className="mb-2 font-semibold">
            {t('net.here')} ({n.room?.members.length} / {MAX_PEOPLE})
          </h3>
          <ul className={n.room && n.room.members.length > 6 ? 'grid grid-cols-2 gap-2' : 'flex flex-col gap-2'}>
            {n.room?.members.map((m) => (
              <li key={m.id} className="flex items-center gap-3 rounded-2xl border border-line bg-panel p-2">
                <Face id={m.avatar} size={48} className={m.on ? '' : 'opacity-50'} />
                <span className="min-w-0 truncate text-lg font-semibold">{m.name}</span>
                {(m.id === n.me || !m.on) && <span className="text-soft">({t(m.id === n.me ? 'net.you' : 'net.away')})</span>}
              </li>
            ))}
          </ul>
        </div>
        <p>{t('net.how')}</p>
        <NameBox />
        {n.host && <p className="text-soft">{t('net.keep')}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-main btn-lg flex-1" onClick={close}>
            {t('result.hub')}
          </button>
          <button
            className="btn btn-line btn-lg"
            onClick={() => {
              online.leave();
              close();
            }}
          >
            {t('net.leaveRoom')}
          </button>
        </div>
      </>
    );
  return (
    <Dialog kind="sheet" title={t('net.title')} onClose={close}>
      <div className="flex flex-col gap-5">{body}</div>
    </Dialog>
  );
}
/** In the village: the way into a room, and afterwards who is in it. */
export function RoomButton() {
  const t = useT(),
    status = useNet((s) => s.status),
    code = useNet((s) => s.code),
    room = useNet((s) => s.room),
    inside = status === 'in';
  return (
    <button className="tool tool-wide" data-room onClick={() => session.overlay({ kind: 'room' })}>
      <Icon n="two" size={28} />
      <span className="text-left leading-tight">
        <span className="block text-[17px] font-bold">{inside ? code : t('net.play')}</span>
        {inside && room && (
          <span className="block text-[13px] font-medium text-soft">
            {room.members.length} / {MAX_PEOPLE}
          </span>
        )}
      </span>
    </button>
  );
}
function Ask({ i }: { i: Invite }) {
  const t = useT(),
    { room, me } = useNet(),
    who = (id: number) => room?.members.find((m) => m.id === id),
    from = who(i.from),
    mine = i.from === me,
    said = i.yes.includes(me);
  if (!from || !room) return null;
  const others = room.members.filter((m) => m.id !== me),
    nobody = mine && others.length > 0 && others.every((m) => i.no.includes(m.id)),
    // friends who are free and have not answered yet
    open = room.members.filter(
      (m) => m.on && !i.yes.includes(m.id) && !i.no.includes(m.id) && !room.games.some((g) => g.seats.includes(m.id)),
    );
  return (
    <section className="net-card pop" aria-label={t('net.wants', { name: from.name })}>
      <div className="flex items-center gap-3">
        <Face id={from.avatar} size={56} />
        <div className="min-w-0 flex-1 text-left">
          <p role="status" className="text-lg leading-snug font-bold">
            {mine
              ? nobody
                ? others.length > 1
                  ? t('net.declinedAll')
                  : t('net.declined', { name: others[0].name })
                : t('net.asked')
              : said
                ? t('net.in', { name: from.name })
                : t('net.wants', { name: from.name })}
          </p>
          <p className="text-soft">
            {t(modeKey(i.mode, 'name'))}, {t(variantKey(i.mode, i.variant))}
          </p>
          {(others.length > 1 || i.yes.length > 1) && (
            <p className="font-semibold" data-ready>
              {t('net.joined', { n: i.yes.length })}
              {(mine || said) &&
                open.length > 0 &&
                `. ${open.length > 2 ? t('net.openMany', { n: open.length }) : t('net.waiting', { name: open.map((m) => m.name).join(', ') })}`}
            </p>
          )}
        </div>
      </div>
      <div className="mt-2 flex gap-2">
        {mine ? (
          <>
            {i.yes.length > 1 && (
              <button className="btn btn-main btn-lg flex-1" data-start onClick={() => online.start(i.id)}>
                {t('net.startGame')}
              </button>
            )}
            <button className="btn btn-line btn-lg flex-1" onClick={() => online.cancel(i.id)}>
              {t('net.cancel')}
            </button>
          </>
        ) : said ? (
          <button className="btn btn-line btn-lg flex-1" onClick={() => online.no(i.id)}>
            {t('net.cancel')}
          </button>
        ) : (
          <>
            <button
              className="btn btn-main btn-lg flex-[1.5]"
              data-yes
              onClick={() => session.teach(i.mode, i.variant, () => online.yes(i.id))}
            >
              <Icon n="play" size={24} />
              {t('net.yes')}
            </button>
            <button className="btn btn-line btn-lg flex-1" onClick={() => online.no(i.id)}>
              {t('net.no')}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
/** Invitations and news about the room, over the village and over solo games. */
export function NetCards() {
  const t = useT(),
    { room, me, notice, lost, status } = useNet(),
    screen = useSession((s) => s.screen),
    seat = useSession((s) => s.me),
    list = seat === null && status === 'in' ? (room?.invites ?? []).filter((i) => i.from === me || !i.no.includes(me)) : [],
    fresh = list.filter((i) => i.from !== me).at(-1)?.id ?? 0;
  useEffect(() => {
    if (!notice) return;
    const x = setTimeout(() => online.clearNotice(notice.id), 5000);
    return () => clearTimeout(x);
  }, [notice]);
  // an open panel would hide the question
  useEffect(() => {
    const s = useSession.getState();
    if (fresh && s.screen === 'hub' && s.overlay) session.overlay(null);
  }, [fresh]);
  return (
    <div className={`net-stack ${screen === 'match' ? 'over-match' : ''}`}>
      {lost && (
        <p role="status" className="net-card font-semibold">
          {t('net.reconnect')}
        </p>
      )}
      {notice && (
        <p key={notice.id} role="status" className="net-card pop text-lg font-semibold">
          {t(notice.k, notice.p)}
        </p>
      )}
      {list.slice(-2).map((i) => (
        <Ask key={i.id} i={i} />
      ))}
    </div>
  );
}
