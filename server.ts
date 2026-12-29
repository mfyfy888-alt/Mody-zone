import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  DOOR_INTERACT_DIST,
  PLAYER_RADIUS,
  WARDROBE_INTERACT_DIST,
  getWardrobeFrontPosition,
  getWardrobeInsidePosition,
} from './src/shared/houseMap.ts';
import {
  getMapDefinition,
  isValidMapId,
  resolveCircleCollisionsForMap,
  type MapDefinition,
  type MapId,
} from './src/shared/maps/index.ts';
import {
  getModeDefinition,
  isValidModeSelection,
  resolveModeSelection,
  type GameModeId,
  type GameModeSelection,
  type SoundWaveEvent,
  type SoundWaveSource,
} from './src/shared/modes/index.ts';
import { stepPlayerPhysics } from './src/shared/movement.ts';
import {
  MAX_PLAYERS,
  PLAYER_COLORS,
  ROOM_CODE_LENGTH,
  ROUND_SONG_DELAY_MS,
  ROUND_SONG_DURATION_MS,
  ROUND_SONG_URL,
  TOOL_MAX_CHARGES,
  type BananaState,
  type ClientMessage,
  type DefenseToolId,
  type EmoteId,
  type EndRoundSummary,
  type GeneratorState,
  type KeyState,
  type MonsterSnapshot,
  type MonsterStateId,
  type PlayerRoundAward,
  type PlayerSnapshot,
  type ReplayFrame,
  type RoomSnapshot,
  type ServerMessage,
  type ToolPickupState,
} from './src/shared/protocol.ts';
import {
  DUAL_BUTTON_HOLD_MS,
  createPuzzlesForMap,
  toPuzzlePublicState,
  validatePuzzleSubmission,
  type PuzzleServerState,
} from './src/shared/puzzles/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const TICK_RATE = 30;
const TICK_DT = 1 / TICK_RATE;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const VALID_TOOLS = new Set<DefenseToolId>(['alarm', 'pan', 'water_gun']);
const VALID_EMOTES = new Set<EmoteId>(['wave', 'laugh', 'scared', 'point']);

const CRAWLER_RADIUS = 0.42;
const CRAWLER_PATROL_SPEED = 1.65;
const CRAWLER_CHASE_SPEED = 4.35;
const CRAWLER_ALERT_PAUSE_MS = 1000;
const CRAWLER_CATCH_DURATION_MS = 2200;
const CRAWLER_CATCH_DIST = 1.25;
const CRAWLER_VOICE_THRESHOLD = 0.24;
const CRAWLER_VOICE_THRESHOLD_SONG = 0.32;

interface MonsterServerState {
  active: boolean;
  x: number;
  z: number;
  yaw: number;
  state: MonsterStateId;
  speed: number;
  targetX: number;
  targetZ: number;
  alertUntil: number;
  stateUntil: number;
  slowUntil: number;
  patrolWaitUntil: number;
  lastSoundPriority: number;
  lastSoundAt: number;
  stuckTimer: number;
  pendingEndAt: number | null;
  lastBroadcastX: number;
  lastBroadcastZ: number;
  lastBroadcastState: MonsterStateId;
}

interface PlayerStats {
  slips: number;
  bananasThrown: number;
  propsBroken: number;
  puzzlesSolved: number;
  emotesSent: number;
  hideSeconds: number;
  mirrorScares: number;
  keysFound: number;
  generatorsOn: number;
}

interface ServerPlayer {
  id: string;
  name: string;
  color: string;
  ws: WebSocket;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  moving: boolean;
  sprinting: boolean;
  flashlightOn: boolean;
  hidingInWardrobeId: string | null;
  lastSeq: number;
  lastInputAt: number;
  simBudget: number;
  lastBudgetRefill: number;
  lastSprintWaveAt: number;
  lastVoiceWaveAt: number;
  tool: DefenseToolId;
  toolCharges: number;
  emote: EmoteId | null;
  emoteUntil: number;
  isSeeker: boolean;
  found: boolean;
  caught: boolean;
  loudInWardrobeUntil: number;
  hideStartedAt: number | null;
  stats: PlayerStats;
}

interface ServerRoom {
  code: string;
  hostId: string;
  phase: 'lobby' | 'exploring' | 'ended';
  mapId: MapId;
  modeSelection: GameModeSelection;
  activeMode: GameModeId;
  toolsEnabled: boolean;
  monsterEnabled: boolean;
  monster: MonsterServerState;
  blackout: boolean;
  nextBlackoutToggleAt: number | null;
  nextKeyRelocateAt: number | null;
  players: Map<string, ServerPlayer>;
  doors: Record<string, boolean>;
  wardrobesOccupied: Record<string, string>;
  brokenProps: Set<string>;
  bananas: BananaState[];
  keys: KeyState[];
  keysCollected: number;
  keysRequired: number;
  generators: GeneratorState[];
  generatorsOn: number;
  generatorsRequired: number;
  toolPickups: ToolPickupState[];
  puzzles: PuzzleServerState[];
  seekerId: string | null;
  hideSeekPhase: 'hiding' | 'seeking' | null;
  hideSeekEndsAt: number | null;
  exitUnlocked: boolean;
  roundStartedAt: number;
  endSummary: EndRoundSummary | null;
  replayRing: ReplayFrame[];
  lastReplaySampleAt: number;
  lastClip: ReplayFrame[];
  lastClipTitleAr: string;
  dirtyTick: boolean;
  songTriggerAt: number | null;
  songStartedAt: number | null;
}

const rooms = new Map<string, ServerRoom>();
const clientRoomMap = new Map<WebSocket, { roomCode: string; playerId: string }>();
const wsAssignedCode = new Map<WebSocket, string>();
const reservedCodes = new Map<string, number>();
const emptyRoomTimers = new Map<string, NodeJS.Timeout>();

function emptyStats(): PlayerStats {
  return {
    slips: 0,
    bananasThrown: 0,
    propsBroken: 0,
    puzzlesSolved: 0,
    emotesSent: 0,
    hideSeconds: 0,
    mirrorScares: 0,
    keysFound: 0,
    generatorsOn: 0,
  };
}

function sanitizeTool(raw: unknown): DefenseToolId {
  return typeof raw === 'string' && VALID_TOOLS.has(raw as DefenseToolId)
    ? (raw as DefenseToolId)
    : 'alarm';
}

function clearEmptyRoomTimer(code: string): void {
  const t = emptyRoomTimers.get(code);
  if (t !== undefined) {
    clearTimeout(t);
    emptyRoomTimers.delete(code);
  }
}

function cleanupExpiredReservations(): void {
  const now = Date.now();
  for (const [code, expiresAt] of reservedCodes.entries()) {
    if (now > expiresAt) reservedCodes.delete(code);
  }
}

function generateRoomCode(): string {
  cleanupExpiredReservations();
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      code += CODE_CHARS[crypto.randomInt(0, CODE_CHARS.length)];
    }
    if (!rooms.has(code) && !reservedCodes.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, ROOM_CODE_LENGTH);
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'لاعب';
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 18);
  return cleaned.length > 0 ? cleaned : 'لاعب';
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(min, Math.min(max, v));
}

function sendJson(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcast(room: ServerRoom, msg: ServerMessage, excludeId?: string): void {
  const payload = JSON.stringify(msg);
  for (const p of room.players.values()) {
    if (excludeId && p.id === excludeId) continue;
    if (p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(payload);
    }
  }
}

function toPlayerSnapshot(p: ServerPlayer): PlayerSnapshot {
  return {
    id: p.id,
    name: p.name,
    color: p.color,
    x: Number(p.x.toFixed(3)),
    y: Number(p.y.toFixed(3)),
    z: Number(p.z.toFixed(3)),
    vx: Number(p.vx.toFixed(3)),
    vy: Number(p.vy.toFixed(3)),
    vz: Number(p.vz.toFixed(3)),
    yaw: Number(p.yaw.toFixed(4)),
    pitch: Number(p.pitch.toFixed(4)),
    grounded: p.grounded,
    moving: p.moving,
    sprinting: p.sprinting,
    flashlightOn: p.flashlightOn,
    hidingInWardrobeId: p.hidingInWardrobeId,
    lastSeq: p.lastSeq,
    tool: p.tool,
    toolCharges: p.toolCharges,
    emote: p.emote && p.emoteUntil > Date.now() ? p.emote : null,
    emoteUntil: p.emoteUntil,
    isSeeker: p.isSeeker,
    found: p.found,
    caught: p.caught,
  };
}

function isMonsterAllowed(room: ServerRoom): boolean {
  return room.monsterEnabled && room.activeMode !== 'hide_seek';
}

function createInitialMonster(map: MapDefinition, active: boolean): MonsterServerState {
  // Spawn far away from the player entry spawn point
  const sp0 = map.spawnPoints[0] ?? { x: 0, z: 6 };
  let best = { x: 0, z: -6 };
  let bestDist = -1;
  for (const r of map.rooms) {
    const cx = (r.minX + r.maxX) / 2;
    const cz = (r.minZ + r.maxZ) / 2;
    const d = Math.hypot(cx - sp0.x, cz - sp0.z);
    if (d > bestDist) {
      bestDist = d;
      best = { x: cx, z: cz };
    }
  }
  const safe = resolveCircleCollisionsForMap(map, best.x, best.z, CRAWLER_RADIUS, {});
  return {
    active,
    x: safe.x,
    z: safe.z,
    yaw: 0,
    state: 'patrol',
    speed: 0,
    targetX: safe.x,
    targetZ: safe.z,
    alertUntil: 0,
    stateUntil: 0,
    slowUntil: 0,
    patrolWaitUntil: 0,
    lastSoundPriority: 0,
    lastSoundAt: 0,
    stuckTimer: 0,
    pendingEndAt: null,
    lastBroadcastX: safe.x,
    lastBroadcastZ: safe.z,
    lastBroadcastState: 'patrol',
  };
}

function toMonsterSnapshot(m: MonsterServerState): MonsterSnapshot | null {
  if (!m.active) return null;
  return {
    x: Number(m.x.toFixed(3)),
    z: Number(m.z.toFixed(3)),
    yaw: Number(m.yaw.toFixed(3)),
    state: m.state,
    speed: Number(m.speed.toFixed(2)),
    targetX: Number(m.targetX.toFixed(2)),
    targetZ: Number(m.targetZ.toFixed(2)),
    active: m.active,
  };
}

function pickRandomPatrolTarget(map: MapDefinition, curX: number, curZ: number): { x: number; z: number } {
  const candidates = map.rooms.map((r) => ({
    x: (r.minX + r.maxX) / 2 + (Math.random() - 0.5) * Math.min(2.4, (r.maxX - r.minX) * 0.45),
    z: (r.minZ + r.maxZ) / 2 + (Math.random() - 0.5) * Math.min(2.4, (r.maxZ - r.minZ) * 0.45),
  }));
  const far = candidates.filter((c) => Math.hypot(c.x - curX, c.z - curZ) > 3.5);
  const pool = far.length > 0 ? far : candidates;
  const pick = pool[Math.floor(Math.random() * pool.length)] ?? { x: 0, z: 0 };
  return resolveCircleCollisionsForMap(map, pick.x, pick.z, CRAWLER_RADIUS, {});
}

function notifyMonsterSound(
  room: ServerRoom,
  x: number,
  z: number,
  priority: number,
  now = Date.now(),
): void {
  const m = room.monster;
  if (room.phase !== 'exploring' || !m.active) return;
  if (m.state === 'catching' || m.state === 'stunned') return;

  const dist = Math.hypot(x - m.x, z - m.z);
  const hearingRange = priority >= 0.75 ? 32 : 24;
  if (dist > hearingRange) return;

  // Higher priority (louder) OR fresher sound overrides current chase target
  const stale = now - m.lastSoundAt > 2400;
  if (m.state === 'chase' && !stale && priority + 0.08 < m.lastSoundPriority) {
    return;
  }

  m.targetX = x;
  m.targetZ = z;
  m.lastSoundPriority = priority;
  m.lastSoundAt = now;
  m.yaw = Math.atan2(x - m.x, z - m.z);

  // Pause 1 second listening & twitching head before running!
  if (m.state === 'patrol') {
    m.state = 'alert';
    m.alertUntil = now + CRAWLER_ALERT_PAUSE_MS;
    m.speed = 0;
    broadcast(room, { type: 'monster:alert', x: Number(x.toFixed(2)), z: Number(z.toFixed(2)) });
  }
}

function stepMonsterAI(room: ServerRoom, map: MapDefinition, dt: number, now: number): boolean {
  const m = room.monster;
  if (room.phase !== 'exploring' || !m.active) return false;

  if (m.pendingEndAt !== null && now >= m.pendingEndAt) {
    m.pendingEndAt = null;
    endRound(room, 'الزحّاف مسك كل اللاعبين!', false);
    return false;
  }

  // Handle temporary states
  if (m.state === 'catching') {
    m.speed = 0;
    if (now >= m.stateUntil) {
      m.state = 'patrol';
      const next = pickRandomPatrolTarget(map, m.x, m.z);
      m.targetX = next.x;
      m.targetZ = next.z;
    }
    return m.state !== m.lastBroadcastState;
  }

  if (m.state === 'stunned') {
    m.speed = 0;
    if (now >= m.stateUntil) {
      m.state = 'patrol';
    }
    return m.state !== m.lastBroadcastState;
  }

  if (m.state === 'alert') {
    m.speed = 0;
    if (now >= m.alertUntil) {
      m.state = 'chase';
    }
    return true;
  }

  const dx = m.targetX - m.x;
  const dz = m.targetZ - m.z;
  const distToTarget = Math.hypot(dx, dz);

  if (distToTarget < 0.9) {
    if (m.state === 'chase') {
      m.state = 'patrol';
      m.patrolWaitUntil = now + 900;
      m.lastSoundPriority = 0;
    }
    if (now >= m.patrolWaitUntil) {
      const next = pickRandomPatrolTarget(map, m.x, m.z);
      m.targetX = next.x;
      m.targetZ = next.z;
    }
    m.speed = 0;
  } else {
    const slowMult = now < m.slowUntil ? 0.5 : 1;
    const baseSpeed = m.state === 'chase' ? CRAWLER_CHASE_SPEED : CRAWLER_PATROL_SPEED;
    const moveSpeed = baseSpeed * slowMult;
    const step = Math.min(distToTarget, moveSpeed * dt);
    const dirX = dx / distToTarget;
    const dirZ = dz / distToTarget;

    // Resolve walls AND closed doors strictly!
    let next = resolveCircleCollisionsForMap(map, m.x + dirX * step, m.z + dirZ * step, CRAWLER_RADIUS, room.doors);
    let moved = Math.hypot(next.x - m.x, next.z - m.z);

    // If blocked by wall/closed door, probe angled tangent directions to slide around corners smoothly
    if (moved < step * 0.35) {
      const baseAngle = Math.atan2(dirX, dirZ);
      const probes = [0.95, -0.95, 1.65, -1.65];
      let bestPos = next;
      let bestGain = moved;
      for (const offset of probes) {
        const ax = Math.sin(baseAngle + offset);
        const az = Math.cos(baseAngle + offset);
        const cand = resolveCircleCollisionsForMap(map, m.x + ax * step, m.z + az * step, CRAWLER_RADIUS, room.doors);
        const g = Math.hypot(cand.x - m.x, cand.z - m.z);
        if (g > bestGain + 0.005) {
          bestGain = g;
          bestPos = cand;
        }
      }
      next = bestPos;
      moved = bestGain;
    }

    if (moved < step * 0.22) {
      m.stuckTimer += dt;
      if (m.stuckTimer > 1.2) {
        m.stuckTimer = 0;
        m.state = 'patrol';
        m.lastSoundPriority = 0;
        const alt = pickRandomPatrolTarget(map, m.x, m.z);
        m.targetX = alt.x;
        m.targetZ = alt.z;
      }
    } else {
      m.stuckTimer = 0;
      const moveYaw = Math.atan2(next.x - m.x, next.z - m.z);
      let dYaw = moveYaw - m.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      m.yaw += dYaw * Math.min(1, dt * 8);
    }

    m.x = next.x;
    m.z = next.z;
    m.speed = moved / Math.max(0.001, dt);
  }

  // Catch check: blind! Only catches if physically close to a non-caught player
  // Wardrobe hides you completely as long as you stay quiet (loudInWardrobeUntil <= now).
  for (const p of room.players.values()) {
    if (p.caught) continue;
    const isHidingQuiet = Boolean(p.hidingInWardrobeId) && now > p.loudInWardrobeUntil;
    if (isHidingQuiet) continue;

    const d = Math.hypot(p.x - m.x, p.z - m.z);
    const catchRange = p.hidingInWardrobeId ? 1.85 : CRAWLER_CATCH_DIST;
    if (d <= catchRange) {
      // Face the player & stand tall screaming!
      m.yaw = Math.atan2(p.x - m.x, p.z - m.z);
      m.state = 'catching';
      m.speed = 0;
      m.stateUntil = now + CRAWLER_CATCH_DURATION_MS;
      p.caught = true;
      p.moving = false;
      p.sprinting = false;
      if (p.hidingInWardrobeId) {
        const wid = p.hidingInWardrobeId;
        p.hidingInWardrobeId = null;
        if (room.wardrobesOccupied[wid] === p.id) {
          delete room.wardrobesOccupied[wid];
          broadcast(room, { type: 'wardrobe:updated', wardrobeId: wid, playerId: null });
        }
      }
      captureReplayClip(room, `الزحّاف مسك ${p.name}!`);
      broadcast(room, { type: 'player:updated', player: toPlayerSnapshot(p) });
      broadcast(room, { type: 'monster:catch', playerId: p.id, x: m.x, z: m.z });
      broadcast(room, { type: 'room:notice', text: `الزحّاف مسك ${p.name}!` });

      const alive = Array.from(room.players.values()).filter((pl) => !pl.caught);
      if (alive.length === 0) {
        m.pendingEndAt = now + CRAWLER_CATCH_DURATION_MS + 350;
      }
      return true;
    }
  }

  const changed =
    m.state !== m.lastBroadcastState ||
    Math.hypot(m.x - m.lastBroadcastX, m.z - m.lastBroadcastZ) > 0.015;
  return changed;
}

function emitSoundWave(
  room: ServerRoom,
  source: SoundWaveSource,
  x: number,
  y: number,
  z: number,
  intensity = 1,
  ownerId?: string,
  force = false,
): void {
  const mode = getModeDefinition(room.activeMode);
  if (!force && !mode.soundWavesEnabled) return;
  const rule = mode.sounds[source];
  const maxRadius = rule && rule.enabled ? rule.maxRadius : source === 'door' ? 10 : 8;
  const duration = rule && rule.enabled ? rule.duration : 1.3;
  const color = rule && rule.enabled ? rule.color : '#f59e0b';

  const clampedIntensity = clamp(intensity, 0.25, 1.0);
  const wave: SoundWaveEvent = {
    id: crypto.randomUUID(),
    source,
    x: Number(x.toFixed(2)),
    y: Number(y.toFixed(2)),
    z: Number(z.toFixed(2)),
    maxRadius: Number((maxRadius * (0.65 + clampedIntensity * 0.35)).toFixed(2)),
    duration,
    intensity: Number(clampedIntensity.toFixed(2)),
    color,
    ownerId,
  };
  broadcast(room, { type: 'sound:wave', wave });
}

function getRoomMap(room: ServerRoom): MapDefinition {
  return getMapDefinition(room.mapId);
}

function createInitialDoors(map: MapDefinition): Record<string, boolean> {
  const doors: Record<string, boolean> = {};
  for (const d of map.doors) doors[d.id] = false;
  return doors;
}

function createInitialKeys(map: MapDefinition, mode: GameModeId): { keys: KeyState[]; required: number } {
  const required = mode === 'keys' || mode === 'friday_night' ? 3 : Math.min(3, map.keySpawns.length);
  const shuffled = [...map.keySpawns].sort(() => Math.random() - 0.5);
  const keys = shuffled.slice(0, required).map((k) => ({
    id: k.id,
    x: k.x,
    y: k.y,
    z: k.z,
    labelAr: k.labelAr,
    collected: false,
  }));
  return { keys, required };
}

function createInitialGenerators(map: MapDefinition): { generators: GeneratorState[]; required: number } {
  const generators = map.generators.map((g) => ({
    id: g.id,
    x: g.x,
    z: g.z,
    labelAr: g.labelAr,
    on: false,
  }));
  return { generators, required: Math.min(3, generators.length) };
}

function createInitialToolPickups(map: MapDefinition): ToolPickupState[] {
  const shuffled = [...map.toolPickups].sort(() => Math.random() - 0.5);
  return shuffled.map((t) => ({ id: t.id, x: t.x, z: t.z, available: true }));
}

function toRoomSnapshot(room: ServerRoom): RoomSnapshot {
  const now = Date.now();
  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    mapId: room.mapId,
    modeSelection: room.modeSelection,
    activeMode: room.activeMode,
    toolsEnabled: room.toolsEnabled,
    monsterEnabled: room.monsterEnabled,
    monster: toMonsterSnapshot(room.monster),
    blackout: room.blackout,
    players: Array.from(room.players.values()).map(toPlayerSnapshot),
    doors: { ...room.doors },
    wardrobesOccupied: { ...room.wardrobesOccupied },
    brokenProps: Array.from(room.brokenProps),
    bananas: room.bananas,
    keys: room.keys,
    keysCollected: room.keysCollected,
    keysRequired: room.keysRequired,
    generators: room.generators,
    generatorsOn: room.generatorsOn,
    generatorsRequired: room.generatorsRequired,
    toolPickups: room.toolPickups,
    puzzles: room.puzzles.map((p) => toPuzzlePublicState(p, now)),
    seekerId: room.seekerId,
    hideSeekPhase: room.hideSeekPhase,
    hideSeekEndsAt: room.hideSeekEndsAt,
    exitUnlocked: room.exitUnlocked,
    endSummary: room.endSummary,
  };
}

function resetRoomForRound(room: ServerRoom, phase: 'lobby' | 'exploring'): void {
  const map = getRoomMap(room);
  const now = Date.now();
  room.phase = phase;
  room.doors = createInitialDoors(map);
  room.wardrobesOccupied = {};
  room.brokenProps.clear();
  room.bananas = [];
  room.blackout = false;
  room.endSummary = null;
  room.replayRing = [];
  room.lastClip = [];
  room.lastClipTitleAr = '';
  room.roundStartedAt = now;
  room.seekerId = null;
  room.hideSeekPhase = null;
  room.hideSeekEndsAt = null;
  room.songStartedAt = null;

  const { keys, required: keysReq } = createInitialKeys(map, room.activeMode);
  room.keys = keys;
  room.keysCollected = 0;
  room.keysRequired = keysReq;

  const { generators, required: gensReq } = createInitialGenerators(map);
  room.generators = generators;
  room.generatorsOn = 0;
  room.generatorsRequired = gensReq;

  room.toolPickups = createInitialToolPickups(map);
  room.puzzles = createPuzzlesForMap(map.id);
  room.monster = createInitialMonster(map, phase === 'exploring' && isMonsterAllowed(room));
  room.exitUnlocked =
    room.activeMode !== 'keys' &&
    room.activeMode !== 'generators' &&
    room.activeMode !== 'friday_night';

  if (phase === 'exploring') {
    room.songTriggerAt = now + ROUND_SONG_DELAY_MS;
    if (room.activeMode === 'friday_night') {
      room.nextBlackoutToggleAt = now + 22_000;
      room.nextKeyRelocateAt = now + 35_000;
    } else {
      room.nextBlackoutToggleAt = null;
      room.nextKeyRelocateAt = null;
    }
    if (room.activeMode === 'hide_seek' && room.players.size > 0) {
      const list = Array.from(room.players.values());
      const seeker = list[Math.floor(Math.random() * list.length)];
      room.seekerId = seeker.id;
      room.hideSeekPhase = 'hiding';
      room.hideSeekEndsAt = now + 25_000;
    }
  } else {
    room.songTriggerAt = null;
    room.nextBlackoutToggleAt = null;
    room.nextKeyRelocateAt = null;
  }

  let idx = 0;
  for (const p of room.players.values()) {
    const sp = map.spawnPoints[idx % map.spawnPoints.length];
    idx++;
    p.x = sp.x;
    p.y = 0;
    p.z = sp.z;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.yaw = sp.yaw;
    p.pitch = 0;
    p.grounded = true;
    p.moving = false;
    p.sprinting = false;
    p.hidingInWardrobeId = null;
    p.hideStartedAt = null;
    p.toolCharges = TOOL_MAX_CHARGES[p.tool];
    p.emote = null;
    p.emoteUntil = 0;
    p.isSeeker = room.seekerId === p.id;
    p.found = false;
    p.caught = false;
    p.loudInWardrobeUntil = 0;
    p.stats = emptyStats();
  }
  room.dirtyTick = true;
}

function captureReplayClip(room: ServerRoom, label: string): void {
  const frames = room.replayRing.slice(-20);
  if (frames.length > 0) {
    frames[frames.length - 1] = { ...frames[frames.length - 1], eventLabel: label };
    room.lastClip = frames;
    room.lastClipTitleAr = label;
  }
}

function buildAwards(room: ServerRoom): PlayerRoundAward[] {
  const now = Date.now();
  const list = Array.from(room.players.values());
  for (const p of list) {
    if (p.hideStartedAt) {
      p.stats.hideSeconds += Math.round((now - p.hideStartedAt) / 1000);
      p.hideStartedAt = null;
    }
  }

  return list.map((p) => {
    const s = p.stats;
    let titleAr = 'المستكشف الشجاع';
    let subtitleAr = 'دخل المكان وطلع سليم';

    if (s.slips >= 2) {
      titleAr = 'ملك الزحلقة 🍌';
      subtitleAr = `اتزحلق ${s.slips} مرات بقشر الموز`;
    } else if (s.bananasThrown >= 2) {
      titleAr = 'عمّ المقالب 😂';
      subtitleAr = `رمى ${s.bananasThrown} قشر موز للصحاب`;
    } else if (s.puzzlesSolved >= 1) {
      titleAr = 'حلال الألغاز 🧠';
      subtitleAr = `حل ${s.puzzlesSolved} لغز للمجموعة`;
    } else if (s.mirrorScares >= 1) {
      titleAr = 'خبير المرايات 🪞';
      subtitleAr = `اتخض من المراية ${s.mirrorScares} مرة`;
    } else if (s.hideSeconds >= 15) {
      titleAr = 'بطل الدواليب 🚪';
      subtitleAr = `قعد مستخبي ${s.hideSeconds} ثانية`;
    } else if (s.propsBroken >= 2) {
      titleAr = 'المكسرجي 💥';
      subtitleAr = `كسر ${s.propsBroken} حاجات في المكان`;
    } else if (s.emotesSent >= 3) {
      titleAr = 'روح القعدة 👋';
      subtitleAr = `عمل ${s.emotesSent} إيموشنات`;
    } else if (s.keysFound >= 1) {
      titleAr = 'صاحب المفاتيح 🔑';
      subtitleAr = `جمع ${s.keysFound} مفتاح`;
    } else if (s.generatorsOn >= 1) {
      titleAr = 'باشمهندس النور ⚡';
      subtitleAr = `شغّل ${s.generatorsOn} مولد`;
    }

    return {
      playerId: p.id,
      name: p.name,
      color: p.color,
      titleAr,
      subtitleAr,
      stats: { ...s },
    };
  });
}

function endRound(room: ServerRoom, reasonAr: string, won: boolean): void {
  if (room.phase === 'ended') return;
  room.phase = 'ended';
  room.songTriggerAt = null;
  room.nextBlackoutToggleAt = null;
  room.nextKeyRelocateAt = null;

  const summary: EndRoundSummary = {
    reasonAr,
    won,
    durationSec: Math.max(1, Math.round((Date.now() - room.roundStartedAt) / 1000)),
    awards: buildAwards(room),
    replayClip: room.lastClip.length > 0 ? room.lastClip : room.replayRing.slice(-18),
    replayEventTitleAr: room.lastClipTitleAr || 'ملخص آخر لحظات الجولة',
  };
  room.endSummary = summary;
  broadcast(room, { type: 'room:ended', summary });
}

function checkExitUnlock(room: ServerRoom): boolean {
  const prev = room.exitUnlocked;
  if (room.activeMode === 'keys' || room.activeMode === 'friday_night') {
    room.exitUnlocked = room.keysCollected >= room.keysRequired;
  } else if (room.activeMode === 'generators') {
    room.exitUnlocked = room.generatorsOn >= room.generatorsRequired;
  }
  if (!prev && room.exitUnlocked) {
    broadcast(room, { type: 'room:notice', text: 'باب الخروج اتفتح! اجروا على المخرج!' });
  }
  return room.exitUnlocked;
}

function pickSpawn(map: MapDefinition, playerIndex: number): { x: number; z: number; yaw: number } {
  return map.spawnPoints[playerIndex % map.spawnPoints.length];
}

function pickColor(room: ServerRoom): string {
  const used = new Set(Array.from(room.players.values()).map((p) => p.color));
  for (const c of PLAYER_COLORS) {
    if (!used.has(c)) return c;
  }
  return PLAYER_COLORS[room.players.size % PLAYER_COLORS.length];
}

function removeClientFromRoom(ws: WebSocket, immediateCleanup = false): void {
  const ref = clientRoomMap.get(ws);
  if (!ref) return;
  clientRoomMap.delete(ws);

  const room = rooms.get(ref.roomCode);
  if (!room) return;

  const player = room.players.get(ref.playerId);
  if (player?.hidingInWardrobeId) {
    const wid = player.hidingInWardrobeId;
    if (room.wardrobesOccupied[wid] === player.id) {
      delete room.wardrobesOccupied[wid];
      broadcast(room, { type: 'wardrobe:updated', wardrobeId: wid, playerId: null });
    }
  }

  room.players.delete(ref.playerId);

  if (room.players.size === 0) {
    if (immediateCleanup) {
      clearEmptyRoomTimer(room.code);
      rooms.delete(room.code);
    } else {
      clearEmptyRoomTimer(room.code);
      const timer = setTimeout(() => {
        emptyRoomTimers.delete(room.code);
        const current = rooms.get(room.code);
        if (current && current.players.size === 0) {
          rooms.delete(room.code);
        }
      }, 20_000);
      emptyRoomTimers.set(room.code, timer);
    }
    return;
  }

  if (room.hostId === ref.playerId) {
    const next = room.players.values().next().value;
    if (next) room.hostId = next.id;
  }

  broadcast(room, { type: 'player:left', playerId: ref.playerId, hostId: room.hostId });
  room.dirtyTick = true;
}

function makePlayer(
  ws: WebSocket,
  name: string,
  color: string,
  spawn: { x: number; z: number; yaw: number },
  tool: DefenseToolId,
): ServerPlayer {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    name,
    color,
    ws,
    x: spawn.x,
    y: 0,
    z: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: spawn.yaw,
    pitch: 0,
    grounded: true,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    moving: false,
    sprinting: false,
    flashlightOn: true,
    hidingInWardrobeId: null,
    lastSeq: 0,
    lastInputAt: now,
    simBudget: 0.25,
    lastBudgetRefill: now,
    lastSprintWaveAt: 0,
    lastVoiceWaveAt: 0,
    tool,
    toolCharges: TOOL_MAX_CHARGES[tool],
    emote: null,
    emoteUntil: 0,
    isSeeker: false,
    found: false,
    caught: false,
    loudInWardrobeUntil: 0,
    hideStartedAt: null,
    stats: emptyStats(),
  };
}

function handleClientMessage(ws: WebSocket, raw: string): void {
  let msg: ClientMessage;
  try {
    msg = JSON.parse(raw) as ClientMessage;
  } catch {
    sendJson(ws, { type: 'error', message: 'رسالة غير صالحة.' });
    return;
  }

  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

  if (msg.type === 'net:ping') {
    sendJson(ws, { type: 'net:pong', sentAt: msg.sentAt, serverTime: Date.now() });
    return;
  }

  if (msg.type === 'room:create') {
    removeClientFromRoom(ws);
    const assigned = wsAssignedCode.get(ws);
    const code = assigned && !rooms.has(assigned) ? assigned : generateRoomCode();
    reservedCodes.delete(code);

    const map = getMapDefinition('house');
    const spawn = pickSpawn(map, 0);
    const player = makePlayer(ws, sanitizeName(msg.name), PLAYER_COLORS[0], spawn, sanitizeTool(msg.tool));
    const { keys, required: keysReq } = createInitialKeys(map, 'classic');
    const { generators, required: gensReq } = createInitialGenerators(map);

    const room: ServerRoom = {
      code,
      hostId: player.id,
      phase: 'lobby',
      mapId: 'house',
      modeSelection: 'classic',
      activeMode: 'classic',
      toolsEnabled: true,
      monsterEnabled: true,
      monster: createInitialMonster(map, false),
      blackout: false,
      nextBlackoutToggleAt: null,
      nextKeyRelocateAt: null,
      players: new Map([[player.id, player]]),
      doors: createInitialDoors(map),
      wardrobesOccupied: {},
      brokenProps: new Set(),
      bananas: [],
      keys,
      keysCollected: 0,
      keysRequired: keysReq,
      generators,
      generatorsOn: 0,
      generatorsRequired: gensReq,
      toolPickups: createInitialToolPickups(map),
      puzzles: createPuzzlesForMap('house'),
      seekerId: null,
      hideSeekPhase: null,
      hideSeekEndsAt: null,
      exitUnlocked: true,
      roundStartedAt: Date.now(),
      endSummary: null,
      replayRing: [],
      lastReplaySampleAt: 0,
      lastClip: [],
      lastClipTitleAr: '',
      dirtyTick: false,
      songTriggerAt: null,
      songStartedAt: null,
    };

    rooms.set(code, room);
    clientRoomMap.set(ws, { roomCode: code, playerId: player.id });
    sendJson(ws, { type: 'room:joined', selfId: player.id, snapshot: toRoomSnapshot(room) });
    return;
  }

  if (msg.type === 'room:join') {
    const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
    const room = rooms.get(code);
    if (!room) {
      sendJson(ws, { type: 'error', message: 'كود الأوضة غير موجود. تأكد من الكود وحاول تاني.' });
      return;
    }
    if (room.players.size >= MAX_PLAYERS) {
      sendJson(ws, { type: 'error', message: 'الأوضة ممتلئة (الحد الأقصى 6 لاعبين).' });
      return;
    }

    removeClientFromRoom(ws, true);
    clearEmptyRoomTimer(code);
    const wasEmpty = room.players.size === 0;
    const map = getRoomMap(room);
    const spawn = pickSpawn(map, room.players.size);
    const player = makePlayer(ws, sanitizeName(msg.name), pickColor(room), spawn, sanitizeTool(msg.tool));

    room.players.set(player.id, player);
    if (wasEmpty) room.hostId = player.id;
    clientRoomMap.set(ws, { roomCode: code, playerId: player.id });
    sendJson(ws, { type: 'room:joined', selfId: player.id, snapshot: toRoomSnapshot(room) });
    const now = Date.now();
    if (room.songStartedAt !== null && now - room.songStartedAt < ROUND_SONG_DURATION_MS) {
      sendJson(ws, { type: 'round:song', startedAt: room.songStartedAt, url: ROUND_SONG_URL });
    }
    broadcast(room, { type: 'player:joined', player: toPlayerSnapshot(player) }, player.id);
    return;
  }

  if (msg.type === 'room:leave') {
    removeClientFromRoom(ws, true);
    return;
  }

  const ref = clientRoomMap.get(ws);
  if (!ref) return;
  const room = rooms.get(ref.roomCode);
  if (!room) return;
  const player = room.players.get(ref.playerId);
  if (!player) return;
  const map = getRoomMap(room);

  switch (msg.type) {
    case 'room:setMode': {
      if (room.hostId !== player.id) return;
      if (!isValidModeSelection(msg.mode)) return;
      room.modeSelection = msg.mode;
      room.activeMode = msg.mode === 'random' ? room.activeMode : msg.mode;
      broadcast(room, {
        type: 'room:modeUpdated',
        modeSelection: room.modeSelection,
        activeMode: room.activeMode,
      });
      break;
    }

    case 'room:setMap': {
      if (room.hostId !== player.id || room.phase !== 'lobby') return;
      if (!isValidMapId(msg.mapId)) return;
      room.mapId = msg.mapId;
      resetRoomForRound(room, 'lobby');
      broadcast(room, { type: 'room:mapUpdated', mapId: room.mapId });
      broadcast(room, { type: 'room:state', snapshot: toRoomSnapshot(room) });
      break;
    }

    case 'room:setToolsEnabled': {
      if (room.hostId !== player.id || room.phase !== 'lobby') return;
      room.toolsEnabled = Boolean(msg.enabled);
      broadcast(room, { type: 'room:toolsEnabledUpdated', enabled: room.toolsEnabled });
      break;
    }

    case 'room:setMonsterEnabled': {
      if (room.hostId !== player.id || room.phase !== 'lobby') return;
      room.monsterEnabled = Boolean(msg.enabled);
      broadcast(room, { type: 'room:monsterEnabledUpdated', enabled: room.monsterEnabled });
      break;
    }

    case 'player:setTool': {
      if (room.phase !== 'lobby') return;
      const tool = sanitizeTool(msg.tool);
      player.tool = tool;
      player.toolCharges = TOOL_MAX_CHARGES[tool];
      broadcast(room, { type: 'player:updated', player: toPlayerSnapshot(player) });
      break;
    }

    case 'room:start': {
      if (room.hostId === player.id && room.phase === 'lobby') {
        room.activeMode = resolveModeSelection(room.modeSelection);
        resetRoomForRound(room, 'exploring');
        broadcast(room, { type: 'room:state', snapshot: toRoomSnapshot(room) });
        if (room.activeMode === 'hide_seek' && room.seekerId) {
          const seekerName = room.players.get(room.seekerId)?.name ?? 'لاعب';
          broadcast(room, {
            type: 'room:notice',
            text: `الباحث هو: ${seekerName}! قدامكم 25 ثانية تستخبوا!`,
          });
        }
      }
      break;
    }

    case 'room:restart': {
      if (room.hostId !== player.id) return;
      resetRoomForRound(room, 'lobby');
      broadcast(room, { type: 'room:state', snapshot: toRoomSnapshot(room) });
      break;
    }

    case 'sound:voice': {
      if (room.phase !== 'exploring' || player.caught) return;
      const level = clamp(msg.level, 0, 1);
      const now = Date.now();
      const songPlayingNow =
        room.songStartedAt !== null && now - room.songStartedAt < ROUND_SONG_DURATION_MS;
      const monsterThreshold = songPlayingNow
        ? CRAWLER_VOICE_THRESHOLD_SONG
        : CRAWLER_VOICE_THRESHOLD;

      // Blind monster ONLY hears loud shouting/laughing — quiet speech is ignored!
      if (level >= monsterThreshold) {
        if (player.hidingInWardrobeId) {
          player.loudInWardrobeUntil = now + 4500;
        }
        notifyMonsterSound(room, player.x, player.z, clamp(level * 1.15, 0.55, 1.0), now);
      }

      const mode = getModeDefinition(room.activeMode);
      if (!mode.soundWavesEnabled || !mode.micLevelDetectionEnabled) return;
      if (level < 0.04) return;
      const rule = mode.sounds.voice;
      if (now - player.lastVoiceWaveAt < rule.cooldownMs) return;
      player.lastVoiceWaveAt = now;
      const scaled = clamp(0.35 + level * 0.9, 0.35, 1.0);
      emitSoundWave(room, 'voice', player.x, 1.35, player.z, scaled, player.id);
      break;
    }

    case 'rtc:offer': {
      if (typeof msg.targetId !== 'string' || !msg.sdp || typeof msg.sdp !== 'object') return;
      const target = room.players.get(msg.targetId);
      if (target && target.id !== player.id) {
        sendJson(target.ws, { type: 'rtc:offer', fromId: player.id, sdp: msg.sdp });
      }
      break;
    }

    case 'rtc:answer': {
      if (typeof msg.targetId !== 'string' || !msg.sdp || typeof msg.sdp !== 'object') return;
      const target = room.players.get(msg.targetId);
      if (target && target.id !== player.id) {
        sendJson(target.ws, { type: 'rtc:answer', fromId: player.id, sdp: msg.sdp });
      }
      break;
    }

    case 'rtc:ice': {
      if (typeof msg.targetId !== 'string' || !msg.candidate || typeof msg.candidate !== 'object') return;
      const target = room.players.get(msg.targetId);
      if (target && target.id !== player.id) {
        sendJson(target.ws, { type: 'rtc:ice', fromId: player.id, candidate: msg.candidate });
      }
      break;
    }

    case 'player:input': {
      if (player.caught) return;
      const now = Date.now();
      const refill = Math.min(0.2, Math.max(0, (now - player.lastBudgetRefill) / 1000));
      player.simBudget = Math.min(0.28, player.simBudget + refill);
      player.lastBudgetRefill = now;

      const seq = Number.isFinite(msg.seq) ? Math.floor(msg.seq) : player.lastSeq;
      if (seq <= player.lastSeq && seq !== 1) return;

      const yaw = Number.isFinite(msg.yaw) ? msg.yaw : player.yaw;
      const pitch = clamp(msg.pitch, -1.25, 1.25);

      if (player.hidingInWardrobeId) {
        const wardrobe = map.wardrobes.find((w) => w.id === player.hidingInWardrobeId);
        if (wardrobe) {
          let deltaYaw = yaw - wardrobe.facingYaw;
          while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
          while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
          player.yaw = wardrobe.facingYaw + clamp(deltaYaw, -0.42, 0.42);
          player.pitch = clamp(pitch, -0.35, 0.35);
        }
        player.lastSeq = seq;
        player.lastInputAt = now;
        room.dirtyTick = true;
        break;
      }

      player.yaw = yaw;
      player.pitch = pitch;
      player.lastSeq = seq;
      player.lastInputAt = now;

      if (room.phase === 'exploring') {
        const requestedDt = clamp(msg.dt, 0.004, 0.055);
        const dt = Math.min(requestedDt, player.simBudget);
        if (dt > 0.001) {
          player.simBudget -= dt;
          stepPlayerPhysics(
            player,
            {
              moveX: clamp(msg.moveX, -1, 1),
              moveZ: clamp(msg.moveZ, -1, 1),
              yaw,
              sprint: Boolean(msg.sprint),
              jumpPressed: Boolean(msg.jump),
            },
            dt,
            room.doors,
            map,
          );
          room.dirtyTick = true;

          const mode = getModeDefinition(room.activeMode);
          if (mode.soundWavesEnabled && player.grounded && player.sprinting) {
            if (now - player.lastSprintWaveAt >= mode.sounds.sprint.cooldownMs) {
              player.lastSprintWaveAt = now;
              emitSoundWave(room, 'sprint', player.x, 0.12, player.z, 0.88, player.id);
            }
          }
          if (player.grounded && player.sprinting) {
            notifyMonsterSound(room, player.x, player.z, 0.62, now);
          }
        }
      }
      break;
    }

    case 'player:flashlight': {
      player.flashlightOn = Boolean(msg.on);
      room.dirtyTick = true;
      break;
    }

    case 'door:toggle': {
      if (player.hidingInWardrobeId) return;
      const door = map.doors.find((d) => d.id === msg.doorId);
      if (!door) return;
      const dist = Math.hypot(player.x - door.x, player.z - door.z);
      if (dist > DOOR_INTERACT_DIST + 0.7) return;

      const nextOpen = !room.doors[door.id];
      room.doors[door.id] = nextOpen;
      if (!nextOpen) {
        for (const p of room.players.values()) {
          if (p.hidingInWardrobeId) continue;
          const resolved = resolveCircleCollisionsForMap(map, p.x, p.z, PLAYER_RADIUS, room.doors);
          p.x = resolved.x;
          p.z = resolved.z;
        }
        room.dirtyTick = true;
      }
      broadcast(room, { type: 'door:updated', doorId: door.id, open: nextOpen });
      emitSoundWave(room, 'door', door.x, 1.0, door.z, 1.0, player.id);
      notifyMonsterSound(room, door.x, door.z, 0.68);
      break;
    }

    case 'wardrobe:toggle': {
      const wardrobe = map.wardrobes.find((w) => w.id === msg.wardrobeId);
      if (!wardrobe) return;

      if (player.hidingInWardrobeId === wardrobe.id) {
        player.hidingInWardrobeId = null;
        if (player.hideStartedAt) {
          player.stats.hideSeconds += Math.round((Date.now() - player.hideStartedAt) / 1000);
          player.hideStartedAt = null;
        }
        if (room.wardrobesOccupied[wardrobe.id] === player.id) {
          delete room.wardrobesOccupied[wardrobe.id];
        }
        const exitPos = getWardrobeFrontPosition(wardrobe);
        const resolved = resolveCircleCollisionsForMap(map, exitPos.x, exitPos.z, PLAYER_RADIUS, room.doors);
        player.x = resolved.x;
        player.y = 0;
        player.z = resolved.z;
        player.vx = 0;
        player.vy = 0;
        player.vz = 0;
        player.grounded = true;
        player.yaw = wardrobe.facingYaw;
        player.pitch = 0;
        room.dirtyTick = true;
        broadcast(room, { type: 'wardrobe:updated', wardrobeId: wardrobe.id, playerId: null });
        return;
      }

      if (player.hidingInWardrobeId) return;
      if (room.wardrobesOccupied[wardrobe.id]) {
        sendJson(ws, { type: 'error', message: 'الدولاب مشغول بالفعل.' });
        return;
      }

      const dist = Math.hypot(player.x - wardrobe.x, player.z - wardrobe.z);
      if (dist > WARDROBE_INTERACT_DIST + 0.7) return;

      player.hidingInWardrobeId = wardrobe.id;
      player.hideStartedAt = Date.now();
      room.wardrobesOccupied[wardrobe.id] = player.id;
      const inside = getWardrobeInsidePosition(wardrobe);
      player.x = inside.x;
      player.y = 0;
      player.z = inside.z;
      player.vx = 0;
      player.vy = 0;
      player.vz = 0;
      player.grounded = true;
      player.yaw = wardrobe.facingYaw;
      player.pitch = 0;
      player.moving = false;
      player.sprinting = false;
      room.dirtyTick = true;
      broadcast(room, { type: 'wardrobe:updated', wardrobeId: wardrobe.id, playerId: player.id });
      break;
    }

    case 'prop:break': {
      if (room.phase !== 'exploring' || room.brokenProps.has(msg.propId)) return;
      const prop = map.props.find((pr) => pr.id === msg.propId);
      if (!prop) return;
      if (Math.hypot(player.x - prop.x, player.z - prop.z) > 3.6) return;
      room.brokenProps.add(prop.id);
      player.stats.propsBroken += 1;
      broadcast(room, {
        type: 'prop:broken',
        propId: prop.id,
        x: prop.x,
        y: prop.y,
        z: prop.z,
        material: prop.material,
      });
      emitSoundWave(room, 'door', prop.x, prop.y, prop.z, 0.95, player.id, room.activeMode === 'blind_monster' || room.activeMode === 'friday_night');
      notifyMonsterSound(room, prop.x, prop.z, 0.85);
      break;
    }

    case 'banana:throw': {
      if (room.phase !== 'exploring' || player.hidingInWardrobeId) return;
      if (room.bananas.length >= 16) room.bananas.shift();
      const fx = -Math.sin(player.yaw);
      const fz = -Math.cos(player.yaw);
      const placed = resolveCircleCollisionsForMap(map, player.x + fx * 1.4, player.z + fz * 1.4, 0.25, room.doors);
      const banana: BananaState = {
        id: crypto.randomUUID(),
        x: Number(placed.x.toFixed(2)),
        z: Number(placed.z.toFixed(2)),
        ownerId: player.id,
        placedAt: Date.now(),
      };
      room.bananas.push(banana);
      player.stats.bananasThrown += 1;
      broadcast(room, { type: 'banana:added', banana });
      break;
    }

    case 'banana:slip': {
      const idx = room.bananas.findIndex((b) => b.id === msg.bananaId);
      if (idx === -1) return;
      const banana = room.bananas[idx];
      room.bananas.splice(idx, 1);
      player.stats.slips += 1;
      captureReplayClip(room, `${player.name} اتزحلق على قشر موز! 🍌`);
      broadcast(room, {
        type: 'banana:removed',
        bananaId: banana.id,
        slippedById: player.id,
        x: banana.x,
        z: banana.z,
      });
      break;
    }

    case 'emote:send': {
      if (!VALID_EMOTES.has(msg.emote)) return;
      const until = Date.now() + 2600;
      player.emote = msg.emote;
      player.emoteUntil = until;
      player.stats.emotesSent += 1;
      broadcast(room, { type: 'emote:shown', playerId: player.id, emote: msg.emote, until });
      break;
    }

    case 'mirror:scare': {
      player.stats.mirrorScares += 1;
      captureReplayClip(room, `${player.name} اتخض من المراية! 🪞`);
      break;
    }

    case 'key:pickup': {
      if (room.phase !== 'exploring') return;
      const key = room.keys.find((k) => k.id === msg.keyId && !k.collected);
      if (!key) return;
      if (Math.hypot(player.x - key.x, player.z - key.z) > 3.2) return;
      key.collected = true;
      room.keysCollected += 1;
      player.stats.keysFound += 1;
      const exitUnlocked = checkExitUnlock(room);
      broadcast(room, {
        type: 'key:updated',
        keys: room.keys,
        collected: room.keysCollected,
        required: room.keysRequired,
        exitUnlocked,
      });
      break;
    }

    case 'generator:toggle': {
      if (room.phase !== 'exploring') return;
      const gen = room.generators.find((g) => g.id === msg.generatorId);
      if (!gen || gen.on) return;
      if (Math.hypot(player.x - gen.x, player.z - gen.z) > 3.2) return;
      gen.on = true;
      room.generatorsOn += 1;
      player.stats.generatorsOn += 1;
      const exitUnlocked = checkExitUnlock(room);
      broadcast(room, {
        type: 'generator:updated',
        generators: room.generators,
        onCount: room.generatorsOn,
        required: room.generatorsRequired,
        exitUnlocked,
      });
      emitSoundWave(room, 'door', gen.x, 1.0, gen.z, 1.0, player.id);
      break;
    }

    case 'puzzle:part': {
      if (room.phase !== 'exploring') return;
      const pz = room.puzzles.find((p) => p.def.id === msg.puzzleId);
      if (!pz || pz.solved) return;
      const part = pz.def.secondaryPoints?.find((pt) => pt.id === msg.partId);
      if (!part) return;
      if (Math.hypot(player.x - part.x, player.z - part.z) > 3.5) return;

      const now = Date.now();
      let solvedNow = false;
      if (pz.def.kind === 'dual_button') {
        pz.partPressTimes[part.id] = now;
        const allPressed = (pz.def.secondaryPoints ?? []).every(
          (pt) => now - (pz.partPressTimes[pt.id] ?? 0) < DUAL_BUTTON_HOLD_MS,
        );
        if (allPressed) {
          pz.solved = true;
          solvedNow = true;
        }
      } else {
        pz.collectedParts.add(part.id);
        if (pz.collectedParts.size >= (pz.def.secondaryPoints?.length ?? 1)) {
          pz.solved = true;
          solvedNow = true;
        }
      }

      if (solvedNow) {
        player.stats.puzzlesSolved += 1;
        if (pz.def.grantsKey) {
          room.keysCollected += 1;
          checkExitUnlock(room);
        }
      }

      broadcast(room, {
        type: 'puzzle:updated',
        puzzle: toPuzzlePublicState(pz, now),
        solvedNow,
        keysCollected: room.keysCollected,
        exitUnlocked: room.exitUnlocked,
      });
      break;
    }

    case 'puzzle:submit': {
      if (room.phase !== 'exploring') return;
      const pz = room.puzzles.find((p) => p.def.id === msg.puzzleId);
      if (!pz || pz.solved) return;
      const now = Date.now();
      const ok = validatePuzzleSubmission(pz, String(msg.answer || ''));
      if (ok) {
        pz.solved = true;
        player.stats.puzzlesSolved += 1;
        if (pz.def.grantsKey) {
          room.keysCollected += 1;
          checkExitUnlock(room);
        }
        broadcast(room, {
          type: 'puzzle:updated',
          puzzle: toPuzzlePublicState(pz, now),
          solvedNow: true,
          keysCollected: room.keysCollected,
          exitUnlocked: room.exitUnlocked,
        });
      } else {
        emitSoundWave(room, 'door', pz.def.x, pz.def.y, pz.def.z, 1.0, player.id, true);
        sendJson(ws, {
          type: 'puzzle:updated',
          puzzle: toPuzzlePublicState(pz, now),
          wrongNow: true,
        });
      }
      break;
    }

    case 'tool:use': {
      if (room.phase !== 'exploring' || !room.toolsEnabled) return;
      if (player.toolCharges <= 0) {
        sendJson(ws, { type: 'room:notice', text: 'أداتك خلصت! دوّر على شحن متوزع في المكان.' });
        return;
      }
      player.toolCharges -= 1;
      broadcast(room, {
        type: 'tool:used',
        playerId: player.id,
        tool: player.tool,
        x: player.x,
        y: 1.0,
        z: player.z,
        chargesLeft: player.toolCharges,
      });
      if (player.tool === 'alarm') {
        emitSoundWave(room, 'door', player.x, 1.0, player.z, 1.0, player.id, true);
        notifyMonsterSound(room, player.x, player.z, 1.0);
      } else if (player.tool === 'pan' && room.monster.active) {
        if (Math.hypot(player.x - room.monster.x, player.z - room.monster.z) <= 3.4) {
          room.monster.state = 'stunned';
          room.monster.stateUntil = Date.now() + 2200;
          broadcast(room, { type: 'room:notice', text: `${player.name} دوّخ الزحّاف بالمقلاية!` });
        }
      } else if (player.tool === 'water_gun' && room.monster.active) {
        if (Math.hypot(player.x - room.monster.x, player.z - room.monster.z) <= 5.6) {
          room.monster.slowUntil = Date.now() + 4000;
          broadcast(room, { type: 'room:notice', text: `${player.name} بطّأ الزحّاف بمسدس المية!` });
        }
      }
      room.dirtyTick = true;
      break;
    }

    case 'tool:pickup': {
      if (room.phase !== 'exploring' || !room.toolsEnabled) return;
      const pickup = room.toolPickups.find((t) => t.id === msg.pickupId && t.available);
      if (!pickup) return;
      if (Math.hypot(player.x - pickup.x, player.z - pickup.z) > 3.0) return;
      const maxC = TOOL_MAX_CHARGES[player.tool];
      if (player.toolCharges >= maxC) {
        sendJson(ws, { type: 'room:notice', text: 'أداتك مشحونة على الآخر!' });
        return;
      }
      pickup.available = false;
      player.toolCharges = Math.min(maxC, player.toolCharges + 1);
      broadcast(room, { type: 'tool:pickupsUpdated', pickups: room.toolPickups });
      sendJson(ws, { type: 'player:updated', player: toPlayerSnapshot(player) });
      room.dirtyTick = true;
      break;
    }

    case 'hideSeek:tag': {
      if (room.phase !== 'exploring' || room.activeMode !== 'hide_seek') return;
      if (player.id !== room.seekerId) return;
      const target = room.players.get(msg.targetId);
      if (!target || target.id === player.id || target.found) return;
      if (Math.hypot(player.x - target.x, player.z - target.z) > 3.2) return;
      target.found = true;
      target.hidingInWardrobeId = null;
      broadcast(room, { type: 'player:updated', player: toPlayerSnapshot(target) });
      broadcast(room, { type: 'room:notice', text: `${player.name} لقى ${target.name}!` });
      const remaining = Array.from(room.players.values()).filter((p) => !p.isSeeker && !p.found);
      if (remaining.length === 0) {
        endRound(room, `${player.name} لقى كل اللاعبين في الاستغماية!`, true);
      }
      break;
    }

    case 'exit:escape': {
      if (room.phase !== 'exploring') return;
      if (!room.exitUnlocked) {
        sendJson(ws, {
          type: 'room:notice',
          text:
            room.activeMode === 'generators'
              ? `شغّل المولدات الأول (${room.generatorsOn}/${room.generatorsRequired})`
              : `اجمع المفاتيح أو حل الألغاز الأول (${room.keysCollected}/${room.keysRequired})`,
        });
        return;
      }
      if (Math.hypot(player.x - map.exitDoor.x, player.z - map.exitDoor.z) > 4.2) return;
      endRound(room, `مبروك! ${player.name} فتح باب الخروج وهربتوا سوا!`, true);
      break;
    }
  }
}

// Fixed-timestep broadcast + idle decay + Friday Night events + replay sampler (30 Hz)
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    // Synchronized mid-round song
    if (room.phase === 'exploring' && room.songTriggerAt !== null && now >= room.songTriggerAt) {
      room.songTriggerAt = null;
      room.songStartedAt = now;
      broadcast(room, { type: 'round:song', startedAt: now, url: ROUND_SONG_URL });
    }

    // Friday Night mode: sudden power cuts & relocating uncollected keys
    if (room.phase === 'exploring' && room.activeMode === 'friday_night') {
      if (room.nextBlackoutToggleAt !== null && now >= room.nextBlackoutToggleAt) {
        room.blackout = !room.blackout;
        room.nextBlackoutToggleAt = now + (room.blackout ? 9_500 : 22_000);
        broadcast(room, { type: 'room:blackout', blackout: room.blackout });
        broadcast(room, {
          type: 'room:notice',
          text: room.blackout ? '⚡ ليلة الجمعة: النور قطع فجأة!' : '💡 النور رجع تاني!',
        });
      }
      if (room.nextKeyRelocateAt !== null && now >= room.nextKeyRelocateAt) {
        room.nextKeyRelocateAt = now + 38_000;
        const map = getRoomMap(room);
        const pool = [...map.keySpawns].sort(() => Math.random() - 0.5);
        let poolIdx = 0;
        let movedAny = false;
        for (const k of room.keys) {
          if (!k.collected && pool[poolIdx]) {
            const np = pool[poolIdx++];
            k.x = np.x;
            k.y = np.y;
            k.z = np.z;
            k.labelAr = np.labelAr;
            movedAny = true;
          }
        }
        if (movedAny) {
          broadcast(room, {
            type: 'key:updated',
            keys: room.keys,
            collected: room.keysCollected,
            required: room.keysRequired,
            exitUnlocked: room.exitUnlocked,
          });
          broadcast(room, { type: 'room:notice', text: '🔑 المفاتيح غيّرت مكانها في الضلمة!' });
        }
      }
    }

    // Hide & Seek hiding timer transition
    if (
      room.phase === 'exploring' &&
      room.activeMode === 'hide_seek' &&
      room.hideSeekPhase === 'hiding' &&
      room.hideSeekEndsAt !== null &&
      now >= room.hideSeekEndsAt
    ) {
      room.hideSeekPhase = 'seeking';
      room.hideSeekEndsAt = now + 180_000;
      broadcast(room, { type: 'room:notice', text: 'الوقت خلص! الباحث بدأ يدوّر!' });
    }

    // Sample lightweight replay frames (4 Hz) during exploration
    if (room.phase === 'exploring' && now - room.lastReplaySampleAt >= 250) {
      room.lastReplaySampleAt = now;
      room.replayRing.push({
        t: now - room.roundStartedAt,
        players: Array.from(room.players.values()).map((p) => ({
          id: p.id,
          name: p.name,
          color: p.color,
          x: Number(p.x.toFixed(2)),
          z: Number(p.z.toFixed(2)),
          yaw: Number(p.yaw.toFixed(2)),
        })),
      });
      if (room.replayRing.length > 28) room.replayRing.shift();
    }

    if (room.phase !== 'exploring' && !room.dirtyTick) continue;

    let anyChanged = room.dirtyTick;
    room.dirtyTick = false;
    const map = getRoomMap(room);

    for (const p of room.players.values()) {
      if (p.hidingInWardrobeId) continue;

      if (now - p.lastInputAt > 140 && (p.moving || !p.grounded || Math.abs(p.vx) > 0.02 || Math.abs(p.vz) > 0.02)) {
        stepPlayerPhysics(
          p,
          { moveX: 0, moveZ: 0, yaw: p.yaw, sprint: false, jumpPressed: false },
          TICK_DT,
          room.doors,
          map,
        );
        anyChanged = true;
      }
    }

    const monsterMoved = stepMonsterAI(room, map, TICK_DT, now);
    if (monsterMoved) anyChanged = true;

    if (anyChanged) {
      const mSnap = toMonsterSnapshot(room.monster);
      if (mSnap) {
        room.monster.lastBroadcastX = room.monster.x;
        room.monster.lastBroadcastZ = room.monster.z;
        room.monster.lastBroadcastState = room.monster.state;
      }
      const players = Array.from(room.players.values()).map(toPlayerSnapshot);
      broadcast(room, { type: 'world:tick', t: now, players, monster: mSnap });
    }
  }
}, 1000 / TICK_RATE);

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, runtime: 'node-dev' });
  });

  app.get('/api/ice', (_req, res) => {
    const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ];
    let hasTurn = false;
    if (process.env.TURN_URLS && process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL) {
      const urls = process.env.TURN_URLS.split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (urls.length > 0) {
        iceServers.push({
          urls,
          username: process.env.TURN_USERNAME,
          credential: process.env.TURN_CREDENTIAL,
        });
        hasTurn = true;
      }
    }
    res.json({ iceServers, hasTurn });
  });

  app.post('/api/rooms', (_req, res) => {
    const code = generateRoomCode();
    reservedCodes.set(code, Date.now() + 60_000);
    res.status(201).json({ code });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    res.json({
      exists: Boolean(room),
      count: room ? room.players.size : 0,
      max: MAX_PLAYERS,
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    try {
      const reqUrl = new URL(req.url || '/ws', 'http://localhost');
      const roomCode = (reqUrl.searchParams.get('room') || '').trim().toUpperCase();
      if (/^[A-Z0-9]{4,6}$/.test(roomCode)) {
        wsAssignedCode.set(ws, roomCode);
      }
    } catch {
      // Ignore malformed query string
    }

    ws.on('message', (data) => {
      handleClientMessage(ws, data.toString());
    });
    ws.on('close', () => {
      wsAssignedCode.delete(ws);
      removeClientFromRoom(ws);
    });
    ws.on('error', () => {
      wsAssignedCode.delete(ws);
      removeClientFromRoom(ws);
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
