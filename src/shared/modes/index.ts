import { blindMonsterMode } from './blindMonster.ts';
import { classicMode } from './classic.ts';
import type { GameModeDefinition, GameModeId, GameModeSelection } from './types.ts';

export const GAME_MODES: Record<GameModeId, GameModeDefinition> = {
  classic: classicMode,
  blind_monster: blindMonsterMode,
};

export const GAME_MODE_LIST: GameModeDefinition[] = [classicMode, blindMonsterMode];

export const MODE_SELECTION_OPTIONS: Array<{
  id: GameModeSelection;
  nameAr: string;
  descAr: string;
}> = [
  {
    id: 'classic',
    nameAr: classicMode.nameAr,
    descAr: classicMode.shortDescAr,
  },
  {
    id: 'blind_monster',
    nameAr: blindMonsterMode.nameAr,
    descAr: blindMonsterMode.shortDescAr,
  },
  {
    id: 'random',
    nameAr: 'عشوائي',
    descAr: 'السيرفر يختار مود عشوائي عند دخول البيت.',
  },
];

export function isValidModeSelection(raw: unknown): raw is GameModeSelection {
  return raw === 'classic' || raw === 'blind_monster' || raw === 'random';
}

export function resolveModeSelection(selection: GameModeSelection): GameModeId {
  if (selection === 'random') {
    const ids = GAME_MODE_LIST.map((m) => m.id);
    return ids[Math.floor(Math.random() * ids.length)];
  }
  return GAME_MODES[selection] ? selection : 'classic';
}

export function getModeDefinition(id: GameModeId): GameModeDefinition {
  return GAME_MODES[id] ?? classicMode;
}

export type { GameModeDefinition, GameModeId, GameModeSelection, SoundWaveEvent, SoundWaveSource } from './types.ts';
