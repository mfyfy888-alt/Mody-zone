import type { GameModeDefinition } from './types.ts';

export const blindMonsterMode: GameModeDefinition = {
  id: 'blind_monster',
  nameAr: 'الوحش الأعمى',
  shortDescAr: 'رؤية شبه معدومة مع موجات صوتية للجري والأبواب والمايك. المشي الهادي صامت.',
  soundWavesEnabled: true,
  blindVisionEnabled: true,
  micLevelDetectionEnabled: true,
  quietWalkEmitsSound: false, // Slow walking never creates sound waves
  blindVisionFogDensity: 0.34,
  blindVisionExposure: 0.14,
  sounds: {
    sprint: {
      enabled: true,
      maxRadius: 7.5,
      duration: 1.25,
      color: '#f59e0b',
      cooldownMs: 360,
    },
    door: {
      enabled: true,
      maxRadius: 11.5,
      duration: 1.75,
      color: '#ef4444',
      cooldownMs: 250,
    },
    voice: {
      enabled: true,
      maxRadius: 9.0,
      duration: 1.35,
      color: '#38bdf8',
      cooldownMs: 260,
    },
  },
};
