import type { AvatarId, GameModeId } from './core/types';

/** Who looks after which game. Whoever you play as is replaced by the friend left over. */
export const HOSTS: Record<GameModeId, AvatarId | 'maly' | 'chan' | 'veha'> = {
  'chol-chhoung': 'dara',
  'bos-angkunh': 'vannak',
  'teanh-proat': 'rith',
  'leak-kanseng': 'bopha',
  'chab-kon-khlaeng': 'maly',
  'sdaech-chong': 'veha',
  'kouh-traloak': 'sreypov',
  'lort-antaek': 'chan',
  'kham-pekuok': 'maly',
  'ram-kaoey': 'sreypov',
  'boum-teuk': 'rith',
  pongrat: 'bopha',
  'lout-bav': 'sokha',
  'dandeum-sloek': 'sokha',
  'veay-kaom': 'chan',
};
