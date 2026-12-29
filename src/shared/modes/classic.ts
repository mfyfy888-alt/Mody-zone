import type { GameModeDefinition } from './types.ts';

export const classicMode: GameModeDefinition = {
  id: 'classic',
  nameAr: 'الوضع الكلاسيكي',
  shortDescAr: 'استكشاف البيت المهجور بالإضاءة والكشاف العادي.',
  soundWavesEnabled: false,
  blindVisionEnabled: false,
  micLevelDetectionEnabled: false,
  quietWalkEmitsSound: false,
  blindVisionFogDensity: 0.082,
  blindVisionExposure: 1.08,
  sounds: {
    sprint: { enabled: false, maxRadius: 0, duration: 0, color: '#d97706', cooldownMs: 500 },
    door: { enabled: false, maxRadius: 0, duration: 0, color: '#dc2626', cooldownMs: 400 },
    voice: { enabled: false, maxRadius: 0, duration: 0, color: '#38bdf8', cooldownMs: 300 },
  },
};
