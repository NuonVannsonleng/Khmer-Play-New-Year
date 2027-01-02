import type { GameModeId, MatchConfig, Sim, VariantId } from './core/types';
import { CholClassicSim } from './chol-chhoung/classic';
import { DuoSim } from './kouh-traloak/duo';
import { RaceSim } from './kouh-traloak/race';
import { LeakRingSim } from './leak-kanseng/classic';
import { LortClassicSim } from './lort-antaek/classic';
import { TeanhClassicSim } from './teanh-proat/classic';
import { CholSim } from './chol-chhoung/sim';
import { TeanhSim } from './teanh-proat/sim';
import { LeakSim } from './leak-kanseng/sim';
import { ChabSim } from './chab-kon-khlaeng/sim';
import { SdaechSim } from './sdaech-chong/sim';
import { KouhSim } from './kouh-traloak/sim';
import { LortSim } from './lort-antaek/sim';
import { KhamSim } from './kham-pekuok/classic';
import { RamSim } from './ram-kaoey/classic';
import { BoumSim } from './boum-teuk/classic';
import { PongSim } from './pongrat/classic';
import { LoutSim } from './lout-bav/classic';
import { SloekSim } from './dandeum-sloek/classic';
import { KaomSim } from './veay-kaom/classic';

export interface ModeInfo {
  id: GameModeId;
  difficulty: 'easy' | 'medium' | 'hard';
  humans: string;
  seconds: string;
  maxLocal: number;
  variants: VariantId[];
  hasPractice: boolean;
  rhythm?: boolean;
  source: string;
}
export const MODES: Record<GameModeId, ModeInfo> = {
  'chol-chhoung': {
    id: 'chol-chhoung',
    difficulty: 'easy',
    humans: '1–2',
    seconds: '20–40',
    maxLocal: 2,
    variants: ['classic', 'main'],
    hasPractice: true,
    source: 'https://km.wikipedia.org/wiki/ល្បែងចោលឈូង',
  },
  'bos-angkunh': {
    id: 'bos-angkunh',
    difficulty: 'medium',
    humans: '1–2',
    seconds: '30–50',
    maxLocal: 2,
    variants: ['classic', 'main'],
    hasPractice: true,
    source: 'https://intocambodia.org/content/bos-angkunh',
  },
  'teanh-proat': {
    id: 'teanh-proat',
    difficulty: 'easy',
    humans: '1–2',
    seconds: '20',
    maxLocal: 2,
    variants: ['classic', 'main'],
    hasPractice: false,
    source: 'https://ich.unesco.org/en/RL/tugging-rituals-and-games-01080',
  },
  'leak-kanseng': {
    id: 'leak-kanseng',
    difficulty: 'medium',
    humans: '1–2',
    seconds: '20–35',
    maxLocal: 2,
    variants: ['classic', 'main'],
    hasPractice: false,
    source: 'https://km.wikipedia.org/wiki/ល្បែងលាក់កន្សែង',
  },
  'chab-kon-khlaeng': {
    id: 'chab-kon-khlaeng',
    difficulty: 'hard',
    humans: '1–2',
    seconds: '30',
    maxLocal: 2,
    variants: ['classic', 'main'],
    hasPractice: false,
    source: 'https://www.cambodianess.com/index.php/article/chap-kon-khleng-a-traditional-khmer-new-year-game',
  },
  'sdaech-chong': {
    id: 'sdaech-chong',
    difficulty: 'easy',
    humans: '1–6',
    seconds: '20–40',
    maxLocal: 6,
    variants: ['classic', 'main', 'challenges'],
    hasPractice: false,
    source: 'https://intocambodia.org/content/sdech-jang-game-king-game',
  },
  'kouh-traloak': {
    id: 'kouh-traloak',
    difficulty: 'medium',
    humans: '1–2',
    seconds: '40',
    maxLocal: 2,
    variants: ['classic', 'race', 'claps', 'main'],
    hasPractice: false,
    rhythm: true,
    source: 'https://akp.gov.kh/kh/post/detail/367588',
  },
  'lort-antaek': {
    id: 'lort-antaek',
    difficulty: 'hard',
    humans: '1–2',
    seconds: '30–45',
    maxLocal: 2,
    variants: ['classic', 'main'],
    hasPractice: false,
    source: 'https://intocambodia.org/content/lout-an-taek-or-jumping-the-trap-game',
  },
  'kham-pekuok': {
    id: 'kham-pekuok',
    difficulty: 'easy',
    humans: '1–2',
    seconds: '35',
    maxLocal: 2,
    variants: ['classic'],
    hasPractice: false,
    source: 'https://intocambodia.org/content/kham-peh-kouk-or-bite-the-jicama-game',
  },
  'ram-kaoey': {
    id: 'ram-kaoey',
    difficulty: 'easy',
    humans: '1–2',
    seconds: '40–70',
    maxLocal: 2,
    variants: ['classic'],
    hasPractice: false,
    source: 'https://datacollective.mozillafoundation.org/datasets/cml9h5vgc01bxmn075sjeftek',
  },
  'boum-teuk': {
    id: 'boum-teuk',
    difficulty: 'medium',
    humans: '1–2',
    seconds: '60',
    maxLocal: 2,
    variants: ['classic'],
    hasPractice: false,
    source: 'https://intocambodia.org/content/bohm-toek-dak-dorb-or-bottle-filling-game',
  },
  pongrat: {
    id: 'pongrat',
    difficulty: 'medium',
    humans: '1–2',
    seconds: '60–90',
    maxLocal: 2,
    variants: ['classic'],
    hasPractice: false,
    source: 'https://intocambodia.org/content/pong-raot-koun-kromom-or-bride-kidnaping-game',
  },
  'lout-bav': {
    id: 'lout-bav',
    difficulty: 'medium',
    humans: '1–2',
    seconds: '45',
    maxLocal: 2,
    variants: ['classic'],
    hasPractice: false,
    source: 'https://intocambodia.org/content/lout-bav-or-jumping-bag-game',
  },
  'dandeum-sloek': {
    id: 'dandeum-sloek',
    difficulty: 'hard',
    humans: '1–2',
    seconds: '40–80',
    maxLocal: 2,
    variants: ['classic'],
    hasPractice: false,
    source: 'https://intocambodia.org/content/dan-derm-sloek-chhoer-or-leaves-racing-game',
  },
  'veay-kaom': {
    id: 'veay-kaom',
    difficulty: 'medium',
    humans: '1–2',
    seconds: '60–120',
    maxLocal: 2,
    variants: ['classic'],
    hasPractice: false,
    source: 'https://intocambodia.org/content/veay-kaom-or-hit-the-earthen-pot',
  },
};
export const CLAPS_SOURCE = 'https://intocambodia.org/content/kuos-tro-loak-or-hit-the-coconut-shell-game';

/** Played by two people at the same moment when they are on separate phones. The rest pass the turn back and forth. */
export const isLive = (mode: GameModeId, variant: VariantId) =>
  mode === 'kouh-traloak' ||
  ['kham-pekuok', 'ram-kaoey', 'boum-teuk', 'pongrat', 'lout-bav', 'dandeum-sloek'].includes(mode) ||
  (variant === 'classic' && ['chol-chhoung', 'teanh-proat', 'leak-kanseng', 'chab-kon-khlaeng', 'lort-antaek'].includes(mode));

/** One match holds everybody who wants to play. In the other games friends play in pairs, side by side, and the pairs add up. */
export const isCrowd = (mode: GameModeId, variant: VariantId) =>
  variant === 'challenges' ||
  ['kham-pekuok', 'ram-kaoey', 'boum-teuk', 'pongrat', 'lout-bav', 'dandeum-sloek'].includes(mode) ||
  (variant === 'classic' && ['bos-angkunh', 'teanh-proat', 'leak-kanseng'].includes(mode));

/** Games where two sides play against each other. In the others everybody plays for themselves. */
export const isTeams = (mode: GameModeId, variant: VariantId) =>
  !isCrowd(mode, variant) || ['bos-angkunh', 'teanh-proat', 'kham-pekuok', 'boum-teuk', 'dandeum-sloek'].includes(mode);

/** Which tutorial somebody has heard. Games whose rules have changed are explained once more. */
export const lesson = (mode: GameModeId, variant: VariantId) =>
  `${mode}:${variant}${variant === 'classic' && ['bos-angkunh', 'pongrat', 'leak-kanseng'].includes(mode) ? ':2' : ''}`;

/** Every mode is created the same way. Only the seed game waits, for its rigid-body solver. */
export async function createSim(cfg: MatchConfig): Promise<Sim> {
  switch (cfg.mode) {
    case 'chol-chhoung':
      return cfg.variant === 'classic' ? new CholClassicSim(cfg) : new CholSim(cfg);
    case 'bos-angkunh': {
      const [{ BosSim }, { BosClassicSim }, { loadRapier }] = await Promise.all([
        import('./bos-angkunh/sim'),
        import('./bos-angkunh/classic'),
        import('./bos-angkunh/physics'),
      ]);
      const lib = await loadRapier();
      return cfg.variant === 'classic' ? new BosClassicSim(cfg, lib) : new BosSim(cfg, lib);
    }
    case 'teanh-proat':
      return cfg.variant === 'classic' ? new TeanhClassicSim(cfg) : new TeanhSim(cfg);
    case 'leak-kanseng':
      return cfg.variant === 'classic' ? new LeakRingSim(cfg) : new LeakSim(cfg);
    case 'chab-kon-khlaeng':
      return new ChabSim(cfg);
    case 'sdaech-chong':
      return new SdaechSim(cfg);
    case 'kouh-traloak':
      if (cfg.live) return new DuoSim(cfg);
      return cfg.variant === 'race' ? new RaceSim(cfg) : new KouhSim(cfg);
    case 'lort-antaek':
      return cfg.variant === 'classic' ? new LortClassicSim(cfg) : new LortSim(cfg);
    case 'kham-pekuok':
      return new KhamSim(cfg);
    case 'ram-kaoey':
      return new RamSim(cfg);
    case 'boum-teuk':
      return new BoumSim(cfg);
    case 'pongrat':
      return new PongSim(cfg);
    case 'lout-bav':
      return new LoutSim(cfg);
    case 'dandeum-sloek':
      return new SloekSim(cfg);
    case 'veay-kaom':
      return new KaomSim(cfg);
  }
}
