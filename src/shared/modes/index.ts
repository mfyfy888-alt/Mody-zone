import { blindMonsterMode } from './blindMonster.ts';
import { classicMode } from './classic.ts';
import type { GameModeDefinition, GameModeId, GameModeSelection } from './types.ts';

const NO_SOUNDS: GameModeDefinition['sounds'] = {
  sprint: { enabled: false, maxRadius: 0, duration: 0, color: '#d97706', cooldownMs: 500 },
  door: { enabled: false, maxRadius: 0, duration: 0, color: '#dc2626', cooldownMs: 400 },
  voice: { enabled: false, maxRadius: 0, duration: 0, color: '#38bdf8', cooldownMs: 300 },
};

export const keysMode: GameModeDefinition = {
  id: 'keys',
  nameAr: 'المفاتيح',
  shortDescAr: 'اجمع المفاتيح أو حل الألغاز عشان تفتح باب الخروج وتهربوا سوا.',
  soundWavesEnabled: false,
  blindVisionEnabled: false,
  micLevelDetectionEnabled: false,
  quietWalkEmitsSound: false,
  blindVisionFogDensity: 0.082,
  blindVisionExposure: 1.05,
  sounds: NO_SOUNDS,
};

export const generatorsMode: GameModeDefinition = {
  id: 'generators',
  nameAr: 'المولدات',
  shortDescAr: 'شغّل المولدات المتفرقة في المكان عشان يرجع النور ويفتح باب الخروج.',
  soundWavesEnabled: false,
  blindVisionEnabled: false,
  micLevelDetectionEnabled: false,
  quietWalkEmitsSound: false,
  blindVisionFogDensity: 0.095,
  blindVisionExposure: 0.9,
  sounds: NO_SOUNDS,
};

export const hideSeekMode: GameModeDefinition = {
  id: 'hide_seek',
  nameAr: 'الاستغماية',
  shortDescAr: 'واحد باحث والباقي يستخبوا جوه الدواليب والأوض! من غير وحش.',
  soundWavesEnabled: false,
  blindVisionEnabled: false,
  micLevelDetectionEnabled: false,
  quietWalkEmitsSound: false,
  blindVisionFogDensity: 0.08,
  blindVisionExposure: 1.08,
  sounds: NO_SOUNDS,
};

export const fridayNightMode: GameModeDefinition = {
  id: 'friday_night',
  nameAr: 'ليلة الجمعة',
  shortDescAr: 'النور بيقطع فجأة كل شوية والمفاتيح بتغيّر مكانها لوحدها!',
  soundWavesEnabled: true,
  blindVisionEnabled: false,
  micLevelDetectionEnabled: true,
  quietWalkEmitsSound: false,
  blindVisionFogDensity: 0.1,
  blindVisionExposure: 0.92,
  sounds: {
    sprint: { enabled: true, maxRadius: 6.5, duration: 1.1, color: '#f59e0b', cooldownMs: 420 },
    door: { enabled: true, maxRadius: 9.5, duration: 1.4, color: '#ef4444', cooldownMs: 300 },
    voice: { enabled: true, maxRadius: 7.5, duration: 1.15, color: '#38bdf8', cooldownMs: 320 },
  },
};

export const GAME_MODES: Record<GameModeId, GameModeDefinition> = {
  classic: classicMode,
  keys: keysMode,
  generators: generatorsMode,
  blind_monster: blindMonsterMode,
  hide_seek: hideSeekMode,
  friday_night: fridayNightMode,
};

export const GAME_MODE_LIST: GameModeDefinition[] = [
  classicMode,
  keysMode,
  generatorsMode,
  blindMonsterMode,
  hideSeekMode,
  fridayNightMode,
];

export const MODE_SELECTION_OPTIONS: Array<{
  id: GameModeSelection;
  nameAr: string;
  descAr: string;
}> = [
  ...GAME_MODE_LIST.map((m) => ({
    id: m.id as GameModeSelection,
    nameAr: m.nameAr,
    descAr: m.shortDescAr,
  })),
  {
    id: 'random',
    nameAr: 'عشوائي',
    descAr: 'السيرفر يختار مود عشوائي عند دخول المكان.',
  },
];

export function isValidModeSelection(raw: unknown): raw is GameModeSelection {
  return (
    raw === 'classic' ||
    raw === 'keys' ||
    raw === 'generators' ||
    raw === 'blind_monster' ||
    raw === 'hide_seek' ||
    raw === 'friday_night' ||
    raw === 'random'
  );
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
