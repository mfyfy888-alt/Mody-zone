import type { GameModeId, GameModeSelection, SoundWaveEvent } from './modes/types.ts';

export const MAX_PLAYERS = 6;
export const ROOM_CODE_LENGTH = 5;
export const ROUND_SONG_URL = '/sounds/song.mp3';
export const ROUND_SONG_DELAY_MS = 45_000;
export const ROUND_SONG_DURATION_MS = 20_500;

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
}

export interface RoomSnapshot {
  code: string;
  hostId: string;
  phase: 'lobby' | 'exploring';
  modeSelection: GameModeSelection;
  activeMode: GameModeId;
  players: PlayerSnapshot[];
  doors: Record<string, boolean>; // true = open
  wardrobesOccupied: Record<string, string>; // wardrobeId -> playerId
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
  | { type: 'room:create'; name: string }
  | { type: 'room:join'; code: string; name: string }
  | { type: 'room:setMode'; mode: GameModeSelection }
  | { type: 'room:start' }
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
  | { type: 'wardrobe:toggle'; wardrobeId: string }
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
  | { type: 'world:tick'; t: number; players: PlayerSnapshot[] }
  | { type: 'door:updated'; doorId: string; open: boolean }
  | { type: 'wardrobe:updated'; wardrobeId: string; playerId: string | null }
  | { type: 'sound:wave'; wave: SoundWaveEvent }
  | { type: 'round:song'; startedAt: number; url: string }
  | { type: 'rtc:offer'; fromId: string; sdp: RtcSessionDesc }
  | { type: 'rtc:answer'; fromId: string; sdp: RtcSessionDesc }
  | { type: 'rtc:ice'; fromId: string; candidate: RtcIceCandidate }
  | { type: 'player:joined'; player: PlayerSnapshot }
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
