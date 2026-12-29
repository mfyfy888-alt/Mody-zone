export type GameModeId =
  | 'classic'
  | 'blind_monster'
  | 'keys'
  | 'generators'
  | 'hide_seek'
  | 'friday_night';
export type GameModeSelection = GameModeId | 'random';

export type SoundWaveSource = 'sprint' | 'door' | 'voice';

export interface SoundWaveEvent {
  id: string;
  source: SoundWaveSource;
  x: number;
  y: number;
  z: number;
  maxRadius: number;
  duration: number; // seconds
  intensity: number; // 0.2 .. 1.0
  color: string;
  ownerId?: string;
}

export interface SoundSourceRule {
  enabled: boolean;
  maxRadius: number;
  duration: number;
  color: string;
  cooldownMs: number;
}

export interface GameModeDefinition {
  id: GameModeId;
  nameAr: string;
  shortDescAr: string;
  soundWavesEnabled: boolean;
  blindVisionEnabled: boolean;
  micLevelDetectionEnabled: boolean;
  quietWalkEmitsSound: boolean;
  blindVisionFogDensity: number;
  blindVisionExposure: number;
  sounds: Record<SoundWaveSource, SoundSourceRule>;
}
