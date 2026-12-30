import type {
  ExtraMonsterAction,
  ExtraMonsterKind,
  ExtraMonsterSnapshot,
} from './extraMonsters.ts';
import type { ForestMissionState } from './forestMission.ts';
import type {
  HouseEscapeItemId,
  HouseEscapeLockId,
  HouseEscapeState,
} from './houseEscape.ts';
import type { MapId } from './maps/types.ts';
import type { GameModeId, GameModeSelection, SoundWaveEvent } from './modes/types.ts';
import type { PuzzlePublicState } from './puzzles/types.ts';

export const MAX_PLAYERS = 6;
export const ROOM_CODE_LENGTH = 5;
export const ROUND_SONG_URL = '/sounds/song.mp3';
export const ROUND_SONG_DELAY_MS = 45_000;
export const ROUND_SONG_DURATION_MS = 20_500;
export const ROUND_SONG_2_URL =
  '/assets/aistudio/WhatsApp_Audio_2026-12-30_at_1.27.58_PM_ef9b4108.mp4';
export const ROUND_SONG_2_GAP_AFTER_FIRST_MS = 60_000;
export const ROUND_SONG_2_DURATION_MS = 18_000;

export type DefenseToolId = 'alarm' | 'pan' | 'water_gun';
export type EmoteId = 'wave' | 'laugh' | 'scared' | 'point';

export const DEFENSE_TOOLS: Array<{
  id: DefenseToolId;
  nameAr: string;
  descAr: string;
  maxCharges: number;
  emoji: string;
}> = [
  { id: 'alarm', nameAr: 'منبه', descAr: 'يشد انتباه الوحش بموجة صوت قوية', maxCharges: 2, emoji: '⏰' },
  { id: 'pan', nameAr: 'مقلاية', descAr: 'ضربة صوتية مضحكة تدوّخ ثانيتين', maxCharges: 2, emoji: '🍳' },
  { id: 'water_gun', nameAr: 'مسدس مية', descAr: 'يرش مية تبطّأ 4 ثواني (من غير دم)', maxCharges: 3, emoji: '🔫' },
];

export const EMOTE_LIST: Array<{ id: EmoteId; emoji: string; labelAr: string }> = [
  { id: 'wave', emoji: '👋', labelAr: 'سلام' },
  { id: 'laugh', emoji: '😂', labelAr: 'ضحك' },
  { id: 'scared', emoji: '😱', labelAr: 'خوف' },
  { id: 'point', emoji: '👉', labelAr: 'هناك' },
];

export const TOOL_MAX_CHARGES: Record<DefenseToolId, number> = {
  alarm: 2,
  pan: 2,
  water_gun: 3,
};

export interface BananaState {
  id: string;
  x: number;
  z: number;
  ownerId: string;
  placedAt: number;
}

export interface KeyState {
  id: string;
  x: number;
  y: number;
  z: number;
  labelAr: string;
  collected: boolean;
  drawerId?: string;
}

export interface GeneratorState {
  id: string;
  x: number;
  z: number;
  labelAr: string;
  on: boolean;
}

export interface ToolPickupState {
  id: string;
  x: number;
  y?: number;
  z: number;
  rotY?: number;
  available: boolean;
}

export interface GatePartState {
  id: string;
  x: number;
  y: number;
  z: number;
  labelAr: string;
  collected: boolean;
}

export interface CemeteryGateState {
  unlocked: boolean;
  open: boolean;
  parts: GatePartState[];
}

export interface PlayerRoundAward {
  playerId: string;
  name: string;
  color: string;
  titleAr: string;
  subtitleAr: string;
  stats: {
    slips: number;
    bananasThrown: number;
    propsBroken: number;
    puzzlesSolved: number;
    emotesSent: number;
    hideSeconds: number;
    mirrorScares: number;
    keysFound: number;
    generatorsOn: number;
  };
}

export interface ReplayFrame {
  t: number; // ms since round start or relative
  players: Array<{ id: string; name: string; color: string; x: number; z: number; yaw: number }>;
  eventLabel?: string;
}

export interface EndRoundSummary {
  reasonAr: string;
  won: boolean;
  durationSec: number;
  awards: PlayerRoundAward[];
  replayClip: ReplayFrame[];
  replayEventTitleAr: string;
}

export interface PlayerSnapshot {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
  moving: boolean;
  sprinting: boolean;
  flashlightOn: boolean;
  hidingInWardrobeId: string | null;
  lastSeq: number;
  tool: DefenseToolId;
  toolCharges: number;
  emote?: EmoteId | null;
  emoteUntil?: number;
  isSeeker?: boolean;
  found?: boolean;
  caught?: boolean;
}

export type MonsterStateId = 'patrol' | 'alert' | 'chase' | 'catching' | 'stunned';

export interface MonsterSnapshot {
  x: number;
  y?: number;
  z: number;
  yaw: number;
  state: MonsterStateId;
  speed: number;
  targetX: number;
  targetZ: number;
  active: boolean;
}

export interface RoomSnapshot {
  code: string;
  hostId: string;
  phase: 'lobby' | 'exploring' | 'ended';
  mapId: MapId;
  modeSelection: GameModeSelection;
  activeMode: GameModeId;
  toolsEnabled: boolean;
  monsterEnabled: boolean;
  extraMonstersEnabled?: boolean;
  monster: MonsterSnapshot | null;
  extraMonster?: ExtraMonsterSnapshot | null;
  extraMonsters?: ExtraMonsterSnapshot[];
  blackout: boolean;
  players: PlayerSnapshot[];
  doors: Record<string, boolean>; // true = open
  drawers?: Record<string, boolean>; // true = open
  wardrobesOccupied: Record<string, string>; // wardrobeId -> playerId
  brokenProps: string[];
  bananas: BananaState[];
  keys: KeyState[];
  keysCollected: number;
  keysRequired: number;
  generators: GeneratorState[];
  generatorsOn: number;
  generatorsRequired: number;
  toolPickups: ToolPickupState[];
  puzzles: PuzzlePublicState[];
  seekerId: string | null;
  hideSeekPhase: 'hiding' | 'seeking' | null;
  hideSeekEndsAt: number | null;
  exitUnlocked: boolean;
  gate?: CemeteryGateState | null;
  forestMission?: ForestMissionState | null;
  houseEscape?: Omit<HouseEscapeState, 'keypadCode'> | null;
  endSummary: EndRoundSummary | null;
}

export interface RtcSessionDesc {
  type: string;
  sdp?: string;
}

export interface RtcIceCandidate {
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

export type ClientMessage =
  | { type: 'room:create'; name: string; tool?: DefenseToolId }
  | { type: 'room:join'; code: string; name: string; tool?: DefenseToolId }
  | { type: 'room:setMode'; mode: GameModeSelection }
  | { type: 'room:setMap'; mapId: MapId }
  | { type: 'room:setToolsEnabled'; enabled: boolean }
  | { type: 'room:setMonsterEnabled'; enabled: boolean }
  | { type: 'room:setExtraMonstersEnabled'; enabled: boolean }
  | { type: 'player:setTool'; tool: DefenseToolId }
  | { type: 'room:start' }
  | { type: 'room:restart' }
  | { type: 'room:leave' }
  | {
      type: 'player:input';
      seq: number;
      moveX: number; // -1..1 (right/left relative to yaw)
      moveZ: number; // -1..1 (forward/back relative to yaw; +1 = forward)
      yaw: number;
      pitch: number;
      sprint: boolean;
      jump: boolean;
      dt: number;
    }
  | { type: 'player:flashlight'; on: boolean }
  | { type: 'door:toggle'; doorId: string }
  | { type: 'drawer:toggle'; drawerId: string }
  | { type: 'wardrobe:toggle'; wardrobeId: string }
  | { type: 'prop:break'; propId: string }
  | { type: 'banana:throw' }
  | { type: 'banana:slip'; bananaId: string }
  | { type: 'emote:send'; emote: EmoteId }
  | { type: 'mirror:scare' }
  | { type: 'key:pickup'; keyId: string }
  | { type: 'generator:toggle'; generatorId: string }
  | { type: 'exit:escape' }
  | { type: 'hideSeek:tag'; targetId: string }
  | { type: 'puzzle:submit'; puzzleId: string; answer: string }
  | { type: 'puzzle:part'; puzzleId: string; partId: string }
  | { type: 'gate:pickup'; partId: string }
  | { type: 'forest:lightLantern'; lanternId: string }
  | { type: 'forest:readGraveNote' }
  | { type: 'forest:inspectGrave'; graveIndex: number }
  | { type: 'forest:pickupMatches' }
  | { type: 'forest:lightCandle' }
  | { type: 'forest:solvePortraits'; order: number[] }
  | { type: 'forest:openSafe'; code: string }
  | { type: 'houseEscape:pickup'; itemId: HouseEscapeItemId }
  | { type: 'houseEscape:readCodeNote' }
  | { type: 'houseEscape:unlockLock'; lockId: HouseEscapeLockId; code?: string }
  | { type: 'tool:use' }
  | { type: 'tool:pickup'; pickupId: string }
  | { type: 'sound:voice'; level: number }
  | { type: 'rtc:offer'; targetId: string; sdp: RtcSessionDesc }
  | { type: 'rtc:answer'; targetId: string; sdp: RtcSessionDesc }
  | { type: 'rtc:ice'; targetId: string; candidate: RtcIceCandidate }
  | { type: 'net:ping'; sentAt: number };

export type ServerMessage =
  | { type: 'error'; message: string }
  | { type: 'room:joined'; selfId: string; snapshot: RoomSnapshot }
  | { type: 'room:state'; snapshot: RoomSnapshot }
  | { type: 'room:modeUpdated'; modeSelection: GameModeSelection; activeMode: GameModeId }
  | { type: 'room:mapUpdated'; mapId: MapId }
  | { type: 'room:toolsEnabledUpdated'; enabled: boolean }
  | { type: 'room:monsterEnabledUpdated'; enabled: boolean }
  | { type: 'room:extraMonstersEnabledUpdated'; enabled: boolean }
  | { type: 'room:blackout'; blackout: boolean }
  | { type: 'room:notice'; text: string }
  | { type: 'room:ended'; summary: EndRoundSummary }
  | { type: 'world:tick'; t: number; players: PlayerSnapshot[]; monster?: MonsterSnapshot | null; extraMonster?: ExtraMonsterSnapshot | null; extraMonsters?: ExtraMonsterSnapshot[] }
  | { type: 'extraMonster:warning'; x: number; y: number; z: number; nameAr: string; kind?: ExtraMonsterKind; action?: ExtraMonsterAction }
  | { type: 'monster:alert'; x: number; z: number }
  | { type: 'monster:catch'; playerId: string; x: number; z: number }
  | { type: 'door:updated'; doorId: string; open: boolean }
  | { type: 'drawer:updated'; drawerId: string; open: boolean }
  | { type: 'wardrobe:updated'; wardrobeId: string; playerId: string | null }
  | { type: 'prop:broken'; propId: string; x: number; y: number; z: number; material: 'glass' | 'ceramic' }
  | { type: 'banana:added'; banana: BananaState }
  | { type: 'banana:removed'; bananaId: string; slippedById?: string; x?: number; z?: number }
  | { type: 'emote:shown'; playerId: string; emote: EmoteId; until: number }
  | { type: 'key:updated'; keys: KeyState[]; collected: number; required: number; exitUnlocked: boolean }
  | { type: 'generator:updated'; generators: GeneratorState[]; onCount: number; required: number; exitUnlocked: boolean }
  | { type: 'puzzle:updated'; puzzle: PuzzlePublicState; solvedNow?: boolean; wrongNow?: boolean; keysCollected?: number; exitUnlocked?: boolean }
  | { type: 'gate:updated'; gate: CemeteryGateState }
  | {
      type: 'forest:updated';
      mission: ForestMissionState;
      bannerAr?: string;
      soundEvent?:
        | 'slam'
        | 'lantern'
        | 'dig'
        | 'candle'
        | 'safe'
        | 'portraits'
        | 'knock'
        | 'bell'
        | 'wolf'
        | 'unlock';
    }
  | {
      type: 'houseEscape:updated';
      state: Omit<HouseEscapeState, 'keypadCode'>;
      unlockedLockId?: HouseEscapeLockId;
      bannerAr?: string;
    }
  | { type: 'houseEscape:codeNote'; code: string; titleAr: string }
  | { type: 'tool:used'; playerId: string; tool: DefenseToolId; x: number; y: number; z: number; chargesLeft: number }
  | { type: 'tool:pickupsUpdated'; pickups: ToolPickupState[] }
  | { type: 'sound:wave'; wave: SoundWaveEvent }
  | { type: 'round:song'; startedAt: number; url: string; durationMs?: number }
  | { type: 'rtc:offer'; fromId: string; sdp: RtcSessionDesc }
  | { type: 'rtc:answer'; fromId: string; sdp: RtcSessionDesc }
  | { type: 'rtc:ice'; fromId: string; candidate: RtcIceCandidate }
  | { type: 'player:joined'; player: PlayerSnapshot }
  | { type: 'player:updated'; player: PlayerSnapshot }
  | { type: 'player:left'; playerId: string; hostId: string }
  | { type: 'net:pong'; sentAt: number; serverTime: number };

export const PLAYER_COLORS = [
  '#c9965c',
  '#7ba0b8',
  '#9eb084',
  '#b8827a',
  '#a68eb8',
  '#c2b278',
];
