'use client';
import { useState } from 'react';
import { AVATARS, type AvatarId, type Difficulty, type GameModeId, type Player, type VariantId } from '@/games/core/types';
import { MODES } from '@/games/registry';
import { type CopyKey, modeKey } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { defaultPlayers, session } from '@/store/session';
import { Dialog, Face, Segments, Toggle } from './Dialog';
import { Icon } from './Icon';
import { useT } from './hooks';

const variantLabel = (m: GameModeId, v: VariantId): CopyKey =>
  v === 'challenges'
    ? 'variant.challenges'
    : v === 'claps'
      ? 'variant.claps'
      : m === 'kouh-traloak'
        ? 'variant.raceName'
        : m === 'sdaech-chong'
          ? 'variant.secretName'
          : 'variant.main';
export function Setup({ mode, local }: { mode: GameModeId; local: boolean }) {
  const t = useT(),
    prefs = usePrefs(),
    info = MODES[mode],
    [variant, setVariant] = useState<VariantId>('main'),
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
  const go = () => {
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
    void session.start({ mode, variant, players: list, practice });
  };
  return (
    <Dialog
      kind="sheet"
      title={`${t(modeKey(mode, 'name'))}: ${local ? t('hub.local') : t('hub.solo')}`}
      onClose={() => session.overlay(null)}
    >
      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
      >
        {info.variants.length > 1 && (
          <div>
            <Segments<VariantId>
              name="variant"
              label={t('setup.variant')}
              value={variant}
              options={info.variants.map((v) => ({ v, label: t(variantLabel(mode, v)) }))}
              onChange={(v) => setVariant(v)}
            />
            {variant !== 'main' && (
              <p className="mt-2 text-sm text-soft">{t(variant === 'claps' ? 'variant.clapsNote' : 'variant.challengesNote')}</p>
            )}
          </div>
        )}
        <div className="flex flex-col gap-4">
          <h3 className="font-medium">{t('setup.title')}</h3>
          {shown.map((p, i) => (
            <div key={p.id} className="flex flex-col gap-2 rounded-[14px] border border-line bg-panel p-3">
              <div className="flex items-center gap-2">
                <Face id={p.avatar} size={44} />
                {p.kind === 'human' && local ? (
                  <input
                    aria-label={t('setup.name', { n: i + 1 })}
                    value={p.displayName}
                    maxLength={16}
                    autoComplete="off"
                    onChange={(e) => {
                      setErr(false);
                      change(i, { displayName: e.target.value });
                    }}
                    className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-page px-3"
                  />
                ) : (
                  <span className="flex-1 font-semibold">
                    {p.kind === 'bot' ? t(`who.${p.avatar}` as CopyKey) : t('setup.you')}
                  </span>
                )}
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
              <div role="group" aria-label={`${t('setup.avatar')}: ${p.displayName}`} className="flex flex-wrap gap-1.5">
                {AVATARS.map((a) => (
                  <button
                    type="button"
                    key={a}
                    aria-pressed={p.avatar === a}
                    aria-label={t(`who.${a}` as CopyKey)}
                    onClick={() => wear(i, a)}
                    className={`rounded-full border-2 p-0.5 ${p.avatar === a ? 'border-terracotta' : 'border-transparent hover:border-line'}`}
                  >
                    <Face id={a} size={40} />
                  </button>
                ))}
              </div>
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
        {!party && (
          <Segments<Difficulty>
            name="difficulty"
            label={local ? t('setup.patternDifficulty') : t('setup.difficulty')}
            value={prefs.difficulty}
            options={(['easy', 'normal', 'hard'] as const).map((v) => ({ v, label: t(`skill.${v}` as CopyKey) }))}
            onChange={(difficulty) => prefs.set({ difficulty })}
          />
        )}
        {(mode !== 'sdaech-chong' || info.hasPractice) && (
          <div className="flex flex-col gap-3">
            {mode !== 'sdaech-chong' && (
              <Toggle
                label={t('setup.assist')}
                note={t('setup.assistNote')}
                on={prefs.assist}
                onChange={(assist) => prefs.set({ assist })}
              />
            )}
            {info.hasPractice && (
              <Toggle label={t('setup.practice')} note={t('setup.practiceNote')} on={practice} onChange={setPractice} />
            )}
          </div>
        )}
        {err && (
          <p role="alert" className="font-medium text-accent">
            {t('setup.nameEmpty')}
          </p>
        )}
        <button type="submit" className="btn btn-main sticky bottom-3 w-full text-lg">
          {t('setup.start')}
        </button>
      </form>
    </Dialog>
  );
}
