'use client';
import { useState } from 'react';
import { AVATARS, type AvatarId, type Difficulty, type GameModeId, type Player, type VariantId } from '@/games/core/types';
import { isCrowd, isLive, isTeams, lesson, MODES } from '@/games/registry';
import { online as net } from '@/net/online';
import { type CopyKey, modeKey } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { defaultPlayers, session, useSession } from '@/store/session';
import { Dialog, Face, Segments, Toggle } from './Dialog';
import { Controls, Steps, variantKey } from './how';
import { Icon } from './Icon';
import { useT } from './hooks';

export function Setup({ mode, local, online = false }: { mode: GameModeId; local: boolean; online?: boolean }) {
  const t = useT(),
    prefs = usePrefs(),
    info = MODES[mode],
    [variant, setVariant] = useState<VariantId>(info.variants[0]),
    touch = useSession((s) => s.input === 'touch'),
    [practice, setPractice] = useState(info.hasPractice && !prefs.practiced.includes(mode)),
    [err, setErr] = useState(false);
  const nameOf = (i: number) => (local ? t('setup.player', { n: i + 1 }) : i ? '' : t('setup.you'));
  const [players, setPlayers] = useState<Player[]>(() => defaultPlayers(local, 2, nameOf));
  const party = local && variant === 'challenges',
    max = party ? 6 : 2,
    shown = players.slice(0, max);
  const change = (i: number, p: Partial<Player>) => setPlayers((l) => l.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const wear = (i: number, a: AvatarId) =>
    setPlayers((l) => l.map((x, k) => (k === i ? { ...x, avatar: a } : x.avatar === a ? { ...x, avatar: l[i].avatar } : x)));
  const taught = prefs.taught.includes(lesson(mode, variant));
  const go = (again = false) => {
    if (online) {
      session.teach(
        mode,
        variant,
        () => {
          net.ask(mode, variant, prefs.difficulty, prefs.assist);
          session.overlay(null);
        },
        again,
      );
      return;
    }
    if (shown.some((p) => p.kind === 'human' && !p.displayName.trim())) {
      setErr(true);
      return;
    }
    const list = shown.map((p) => ({
      ...p,
      displayName: p.kind === 'bot' ? t(`who.${p.avatar}` as CopyKey) : p.displayName.trim(),
    }));
    if (local)
      prefs.set({ seats: list.map((p, i) => ({ name: p.displayName === nameOf(i) ? '' : p.displayName, avatar: p.avatar })) });
    else
      prefs.set({
        seats: [
          { name: prefs.seats[0].name, avatar: list[0].avatar },
          { ...prefs.seats[1], avatar: list[1].avatar },
          ...prefs.seats.slice(2),
        ],
      });
    session.teach(mode, variant, () => void session.start({ mode, variant, players: list, practice }), again);
  };
  return (
    <Dialog
      kind="sheet"
      title={`${t(modeKey(mode, 'name'))}${local ? `: ${t('hub.local')}` : online ? `: ${t('net.together')}` : ''}`}
      onClose={() => session.overlay(null)}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
      >
        <Steps mode={mode} variant={variant} />
        <Controls mode={mode} variant={variant} touch={touch || prefs.pads === 'always'} />
        {taught && (
          <button type="button" className="btn btn-two btn-lg w-full" data-teach onClick={() => go(true)}>
            <Icon n="sound" size={24} />
            {t('teach.again')}
          </button>
        )}
        {info.variants.length > 1 && (
          <div>
            <Segments<VariantId>
              name="variant"
              label={t('setup.variant')}
              value={variant}
              options={info.variants.map((v) => ({ v, label: t(variantKey(mode, v)) }))}
              onChange={(v) => setVariant(v)}
            />
            <p className="mt-2 text-[15px] text-soft">
              {t(
                variant === 'classic'
                  ? 'variant.classicNote'
                  : variant === 'challenges'
                    ? 'variant.challengesNote'
                    : 'variant.arcadeNote',
              )}
            </p>
          </div>
        )}
        {online && (
          <div className="rounded-2xl border border-line bg-panel p-3">
            <p className="font-semibold">
              {t(!isCrowd(mode, variant) ? 'net.pairs' : isTeams(mode, variant) ? 'net.sides' : 'net.everyone')}
            </p>
            <p className="text-soft">{t(isLive(mode, variant) ? 'net.atOnce' : 'net.turns')}</p>
          </div>
        )}
        {local && (
          <div className="flex flex-col gap-3">
            <h3 className="font-medium">{t('setup.title')}</h3>
            {shown.map((p, i) => (
              <div key={p.id} className="flex flex-col gap-2 rounded-2xl border border-line bg-panel p-3">
                <div className="flex items-center gap-2">
                  <Face id={p.avatar} size={52} />
                  <input
                    aria-label={t('setup.name', { n: i + 1 })}
                    value={p.displayName}
                    maxLength={16}
                    autoComplete="off"
                    onChange={(e) => {
                      setErr(false);
                      change(i, { displayName: e.target.value });
                    }}
                    className="h-13 min-w-0 flex-1 rounded-xl border border-line bg-page px-3 text-lg"
                  />
                  {party && players.length > 2 && i >= 2 && (
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={t('setup.remove', { n: i + 1 })}
                      onClick={() => setPlayers((l) => l.filter((_, k) => k !== i))}
                    >
                      <Icon n="close" />
                    </button>
                  )}
                </div>
                <Faces value={p.avatar} label={`${t('setup.avatar')}: ${p.displayName}`} onPick={(a) => wear(i, a)} />
              </div>
            ))}
            {party && shown.length < 6 && (
              <button
                type="button"
                className="btn btn-line self-start"
                onClick={() =>
                  setPlayers((l) =>
                    defaultPlayers(true, l.length + 1, nameOf).map(
                      (p, i) => l[i] ?? { ...p, avatar: AVATARS.find((a) => !l.some((x) => x.avatar === a))! },
                    ),
                  )
                }
              >
                <Icon n="plus" size={18} />
                {t('setup.add')}
              </button>
            )}
          </div>
        )}
        {!party && !(mode === 'sdaech-chong' && (online || variant !== 'challenges')) && (
          <Segments<Difficulty>
            name="difficulty"
            label={local || online ? t('setup.patternDifficulty') : t('setup.difficulty')}
            value={prefs.difficulty}
            options={(['easy', 'normal', 'hard'] as const).map((v) => ({ v, label: t(`skill.${v}` as CopyKey) }))}
            onChange={(difficulty) => prefs.set({ difficulty })}
          />
        )}
        {(mode !== 'sdaech-chong' || (!local && !online)) && (
          <details className="rounded-2xl border border-line px-4">
            <summary className="flex min-h-13 cursor-pointer items-center font-medium">{t('setup.more')}</summary>
            <div className="flex flex-col gap-3 pb-4">
              {!local && !online && (
                <div>
                  <p className="mb-2 font-medium">{t('setup.rival')}</p>
                  <Faces value={players[1].avatar} label={t('setup.rival')} not={players[0].avatar} onPick={(a) => wear(1, a)} />
                </div>
              )}
              {mode !== 'sdaech-chong' && (
                <Toggle
                  label={t('setup.assist')}
                  note={t('setup.assistNote')}
                  on={prefs.assist}
                  onChange={(assist) => prefs.set({ assist })}
                />
              )}
              {info.hasPractice && !online && variant === 'main' && (
                <Toggle label={t('setup.practice')} note={t('setup.practiceNote')} on={practice} onChange={setPractice} />
              )}
            </div>
          </details>
        )}
        {err && (
          <p role="alert" className="font-medium text-accent">
            {t('setup.nameEmpty')}
          </p>
        )}
        <button type="submit" className="btn btn-main btn-xl sticky bottom-3 w-full">
          <Icon n={online ? 'two' : 'play'} size={26} />
          {t(online ? 'net.askGo' : 'setup.start')}
        </button>
      </form>
    </Dialog>
  );
}
function Faces({ value, label, not, onPick }: { value: AvatarId; label: string; not?: AvatarId; onPick(a: AvatarId): void }) {
  const t = useT();
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {AVATARS.filter((a) => a !== not).map((a) => (
        <button
          type="button"
          key={a}
          aria-pressed={value === a}
          aria-label={t(`who.${a}` as CopyKey)}
          onClick={() => onPick(a)}
          className={`rounded-full border-3 p-0.5 ${value === a ? 'border-terracotta' : 'border-transparent hover:border-line'}`}
        >
          <Face id={a} size={48} />
        </button>
      ))}
    </div>
  );
}
