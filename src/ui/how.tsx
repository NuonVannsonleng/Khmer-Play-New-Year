import type { GameModeId, VariantId } from '@/games/core/types';
import { type CopyKey, PREFIX } from '@/i18n';
import { Icon, type IconName } from './Icon';
import { useT } from './hooks';

/** One control: what to press, what it looks like on a touch screen, and what it does. */
interface Control {
  keys: string[];
  icon: IconName;
  does: CopyKey;
}
const LR = ['A', 'D'],
  MOVE = ['W', 'A', 'S', 'D'],
  SP = ['Space'];
const both = (...c: Control[]) => c;
const CONTROLS: Record<GameModeId, Partial<Record<VariantId, Control[]>> & { main: Control[] }> = {
  'chol-chhoung': {
    classic: both({ keys: LR, icon: 'two', does: 'ctl.slide' }, { keys: SP, icon: 'hand', does: 'ctl.catchThrow' }),
    main: both(
      { keys: LR, icon: 'two', does: 'ctl.slide' },
      { keys: ['W', 'S'], icon: 'up', does: 'ctl.angle' },
      { keys: SP, icon: 'hand', does: 'ctl.holdThrow' },
    ),
  },
  'bos-angkunh': {
    classic: both(
      { keys: LR, icon: 'two', does: 'ctl.turn' },
      { keys: SP, icon: 'hand', does: 'ctl.holdFlick' },
      { keys: SP, icon: 'hand', does: 'ctl.knee' },
    ),
    main: both({ keys: LR, icon: 'two', does: 'ctl.turn' }, { keys: SP, icon: 'hand', does: 'ctl.holdFlick' }),
  },
  'teanh-proat': {
    classic: both({ keys: LR, icon: 'two', does: 'ctl.pull' }),
    main: both({ keys: LR, icon: 'two', does: 'ctl.pull' }, { keys: SP, icon: 'spark', does: 'pad.surge' }),
  },
  'leak-kanseng': {
    classic: both(
      { keys: SP, icon: 'hand', does: 'pad.drop' },
      { keys: SP, icon: 'eye', does: 'pad.check' },
      { keys: LR, icon: 'foot', does: 'ctl.run' },
    ),
    main: both(
      { keys: SP, icon: 'hand', does: 'pad.drop' },
      { keys: LR, icon: 'foot', does: 'ctl.run' },
      { keys: ['Shift'], icon: 'foot', does: 'pad.sneak' },
    ),
  },
  'chab-kon-khlaeng': {
    classic: both({ keys: MOVE, icon: 'two', does: 'ctl.move' }, { keys: SP, icon: 'shield', does: 'ctl.blockDash' }),
    main: both({ keys: MOVE, icon: 'two', does: 'ctl.move' }, { keys: SP, icon: 'shield', does: 'pad.block' }),
  },
  'sdaech-chong': { main: both({ keys: ['1', '2', '3'], icon: 'hand', does: 'ctl.choose' }) },
  'kouh-traloak': {
    classic: both({ keys: SP, icon: 'hand', does: 'ctl.knock' }),
    claps: both({ keys: SP, icon: 'hand', does: 'ctl.knock' }),
    race: both({ keys: LR, icon: 'foot', does: 'ctl.stepEven' }),
    main: both({ keys: LR, icon: 'foot', does: 'ctl.stepBeat' }),
  },
  'lort-antaek': {
    classic: both({ keys: LR, icon: 'two', does: 'ctl.circle' }, { keys: SP, icon: 'up', does: 'ctl.jumpRaise' }),
    main: both({ keys: SP, icon: 'up', does: 'pad.jump' }),
  },
  'kham-pekuok': { main: both({ keys: SP, icon: 'hand', does: 'ctl.bite' }) },
  'ram-kaoey': {
    main: both({ keys: SP, icon: 'hand', does: 'ctl.sit' }, { keys: LR, icon: 'two', does: 'ctl.pace' }),
  },
  'boum-teuk': { main: both({ keys: SP, icon: 'hand', does: 'ctl.sip' }, { keys: LR, icon: 'foot', does: 'ctl.run' }) },
  pongrat: { main: both({ keys: SP, icon: 'hand', does: 'ctl.tapSwap' }, { keys: LR, icon: 'foot', does: 'ctl.run' }) },
  'lout-bav': { main: both({ keys: SP, icon: 'up', does: 'ctl.hop' }, { keys: LR, icon: 'two', does: 'ctl.lean' }) },
  'dandeum-sloek': { main: both({ keys: MOVE, icon: 'two', does: 'ctl.move' }, { keys: SP, icon: 'hand', does: 'ctl.grab' }) },
  'veay-kaom': { main: both({ keys: MOVE, icon: 'two', does: 'ctl.turnWalk' }, { keys: SP, icon: 'hand', does: 'ctl.hit' }) },
};
export const howKey = (m: GameModeId, v: VariantId, n: 1 | 2 | 3) => `how.${PREFIX[m]}.${v}.${n}` as CopyKey;
export const variantKey = (m: GameModeId, v: VariantId): CopyKey =>
  m === 'kouh-traloak'
    ? (`variant.kouh.${v}` as CopyKey)
    : v === 'challenges'
      ? 'variant.challenges'
      : v === 'classic'
        ? 'variant.classic'
        : 'variant.arcade';

export function Steps({ mode, variant }: { mode: GameModeId; variant: VariantId }) {
  const t = useT();
  return (
    <ol className="flex flex-col gap-2.5">
      {([1, 2, 3] as const).map((n) => (
        <li key={n} className="flex items-center gap-3 rounded-2xl border border-line bg-panel px-3 py-2.5">
          <span aria-hidden className="step-n">
            {n}
          </span>
          <span className="text-[17px] leading-snug font-medium">{t(howKey(mode, variant, n))}</span>
        </li>
      ))}
    </ol>
  );
}
export function Controls({ mode, variant, touch }: { mode: GameModeId; variant: VariantId; touch: boolean }) {
  const t = useT(),
    list = CONTROLS[mode][variant] ?? CONTROLS[mode].main;
  return (
    <ul className="flex flex-wrap gap-2">
      {list.map((c) => (
        <li key={c.does} className="flex min-h-14 items-center gap-2.5 rounded-2xl bg-[var(--chip)] px-3 py-2 font-medium">
          {touch ? (
            <span aria-hidden className="grid h-10 w-10 flex-none place-items-center rounded-full bg-terracotta text-white">
              <Icon n={c.icon} size={24} />
            </span>
          ) : (
            <span className="flex gap-1">
              {c.keys.map((k) => (
                <kbd key={k} className="key">
                  {k}
                </kbd>
              ))}
            </span>
          )}
          <span>{t(c.does)}</span>
        </li>
      ))}
    </ul>
  );
}
