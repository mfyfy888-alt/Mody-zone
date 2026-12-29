import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  DOOR_INTERACT_DIST,
  DOORS,
  PLAYER_RADIUS,
  SPAWN_POINTS,
  WARDROBE_INTERACT_DIST,
  WARDROBES,
  getWardrobeFrontPosition,
  getWardrobeInsidePosition,
  resolveCircleCollisions,
} from './src/shared/houseMap.ts';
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
  type ClientMessage,
  type PlayerSnapshot,
  type RoomSnapshot,
  type ServerMessage,
} from './src/shared/protocol.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const TICK_RATE = 30;
const TICK_DT = 1 / TICK_RATE;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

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
}

interface ServerRoom {
  code: string;
  hostId: string;
  phase: 'lobby' | 'exploring';
  modeSelection: GameModeSelection;
  activeMode: GameModeId;
  players: Map<string, ServerPlayer>;
  doors: Record<string, boolean>;
  wardrobesOccupied: Record<string, string>;
  dirtyTick: boolean;
  songTriggerAt: number | null;
  songStartedAt: number | null;
}

const rooms = new Map<string, ServerRoom>();
const clientRoomMap = new Map<WebSocket, { roomCode: string; playerId: string }>();
const wsAssignedCode = new Map<WebSocket, string>();
const reservedCodes = new Map<string, number>();
const emptyRoomTimers = new Map<string, NodeJS.Timeout>();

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
  };
}

function emitSoundWave(
  room: ServerRoom,
  source: SoundWaveSource,
  x: number,
  y: number,
  z: number,
  intensity = 1,
  ownerId?: string,
): void {
  const mode = getModeDefinition(room.activeMode);
  if (!mode.soundWavesEnabled) return;
  const rule = mode.sounds[source];
  if (!rule || !rule.enabled) return;

  const clampedIntensity = clamp(intensity, 0.25, 1.0);
  const wave: SoundWaveEvent = {
    id: crypto.randomUUID(),
    source,
    x: Number(x.toFixed(2)),
    y: Number(y.toFixed(2)),
    z: Number(z.toFixed(2)),
    maxRadius: Number((rule.maxRadius * (0.65 + clampedIntensity * 0.35)).toFixed(2)),
    duration: rule.duration,
    intensity: Number(clampedIntensity.toFixed(2)),
    color: rule.color,
    ownerId,
  };
  broadcast(room, { type: 'sound:wave', wave });
}

function toRoomSnapshot(room: ServerRoom): RoomSnapshot {
  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    modeSelection: room.modeSelection,
    activeMode: room.activeMode,
    players: Array.from(room.players.values()).map(toPlayerSnapshot),
    doors: { ...room.doors },
    wardrobesOccupied: { ...room.wardrobesOccupied },
  };
}

function createInitialDoors(): Record<string, boolean> {
  const doors: Record<string, boolean> = {};
  for (const d of DOORS) {
    doors[d.id] = false;
  }
  return doors;
}

function pickSpawn(playerIndex: number): { x: number; z: number; yaw: number } {
  return SPAWN_POINTS[playerIndex % SPAWN_POINTS.length];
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

function handleClientMessage(ws: WebSocket, raw: string): void {
  let msg: ClientMessage;
  try {
    msg = JSON.parse(raw) as ClientMessage;
  } catch {
    sendJson(ws, { type: 'error', message: 'رسالة غير صالحة.' });
    return;
  }

  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
    return;
  }

  if (msg.type === 'net:ping') {
    sendJson(ws, { type: 'net:pong', sentAt: msg.sentAt, serverTime: Date.now() });
    return;
  }

  if (msg.type === 'room:create') {
    removeClientFromRoom(ws);
    const assigned = wsAssignedCode.get(ws);
    const code = assigned && !rooms.has(assigned) ? assigned : generateRoomCode();
    reservedCodes.delete(code);
    const playerId = crypto.randomUUID();
    const spawn = pickSpawn(0);
    const now = Date.now();
    const player: ServerPlayer = {
      id: playerId,
      name: sanitizeName(msg.name),
      color: PLAYER_COLORS[0],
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
    };

    const room: ServerRoom = {
      code,
      hostId: playerId,
      phase: 'lobby',
      modeSelection: 'classic',
      activeMode: 'classic',
      players: new Map([[playerId, player]]),
      doors: createInitialDoors(),
      wardrobesOccupied: {},
      dirtyTick: false,
      songTriggerAt: null,
      songStartedAt: null,
    };

    rooms.set(code, room);
    clientRoomMap.set(ws, { roomCode: code, playerId });
    sendJson(ws, { type: 'room:joined', selfId: playerId, snapshot: toRoomSnapshot(room) });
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
    const playerId = crypto.randomUUID();
    const spawn = pickSpawn(room.players.size);
    const now = Date.now();
    const player: ServerPlayer = {
      id: playerId,
      name: sanitizeName(msg.name),
      color: pickColor(room),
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
    };

    room.players.set(playerId, player);
    if (wasEmpty) {
      room.hostId = playerId;
    }
    clientRoomMap.set(ws, { roomCode: code, playerId });
    sendJson(ws, { type: 'room:joined', selfId: playerId, snapshot: toRoomSnapshot(room) });
    if (room.songStartedAt !== null && now - room.songStartedAt < ROUND_SONG_DURATION_MS) {
      sendJson(ws, { type: 'round:song', startedAt: room.songStartedAt, url: ROUND_SONG_URL });
    }
    broadcast(room, { type: 'player:joined', player: toPlayerSnapshot(player) }, playerId);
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

    case 'room:start': {
      if (room.hostId === player.id && room.phase !== 'exploring') {
        room.activeMode = resolveModeSelection(room.modeSelection);
        room.phase = 'exploring';
        room.songTriggerAt = Date.now() + ROUND_SONG_DELAY_MS;
        room.songStartedAt = null;
        broadcast(room, { type: 'room:state', snapshot: toRoomSnapshot(room) });
      }
      break;
    }

    case 'sound:voice': {
      if (room.phase !== 'exploring') return;
      const mode = getModeDefinition(room.activeMode);
      if (!mode.soundWavesEnabled || !mode.micLevelDetectionEnabled) return;
      const level = clamp(msg.level, 0, 1);
      if (level < 0.04) return;
      const now = Date.now();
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
      const now = Date.now();
      // Refill anti-speedhack simulation budget (up to 0.28s burst cushion for jitter)
      const refill = Math.min(0.2, Math.max(0, (now - player.lastBudgetRefill) / 1000));
      player.simBudget = Math.min(0.28, player.simBudget + refill);
      player.lastBudgetRefill = now;

      const seq = Number.isFinite(msg.seq) ? Math.floor(msg.seq) : player.lastSeq;
      if (seq <= player.lastSeq && seq !== 1) return;

      const yaw = Number.isFinite(msg.yaw) ? msg.yaw : player.yaw;
      const pitch = clamp(msg.pitch, -1.25, 1.25);

      if (player.hidingInWardrobeId) {
        const wardrobe = WARDROBES.find((w) => w.id === player.hidingInWardrobeId);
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
          );
          room.dirtyTick = true;

          // Emit sound wave ONLY when sprinting (slow walking is strictly silent!)
          const mode = getModeDefinition(room.activeMode);
          if (mode.soundWavesEnabled && player.grounded && player.sprinting) {
            if (now - player.lastSprintWaveAt >= mode.sounds.sprint.cooldownMs) {
              player.lastSprintWaveAt = now;
              emitSoundWave(room, 'sprint', player.x, 0.12, player.z, 0.88, player.id);
            }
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
      const door = DOORS.find((d) => d.id === msg.doorId);
      if (!door) return;
      const dist = Math.hypot(player.x - door.x, player.z - door.z);
      if (dist > DOOR_INTERACT_DIST + 0.5) return;

      const nextOpen = !room.doors[door.id];
      room.doors[door.id] = nextOpen;
      if (!nextOpen) {
        for (const p of room.players.values()) {
          if (p.hidingInWardrobeId) continue;
          const resolved = resolveCircleCollisions(p.x, p.z, PLAYER_RADIUS, room.doors);
          p.x = resolved.x;
          p.z = resolved.z;
        }
        room.dirtyTick = true;
      }
      broadcast(room, { type: 'door:updated', doorId: door.id, open: nextOpen });
      emitSoundWave(room, 'door', door.x, 1.0, door.z, 1.0, player.id);
      break;
    }

    case 'wardrobe:toggle': {
      const wardrobe = WARDROBES.find((w) => w.id === msg.wardrobeId);
      if (!wardrobe) return;

      if (player.hidingInWardrobeId === wardrobe.id) {
        player.hidingInWardrobeId = null;
        if (room.wardrobesOccupied[wardrobe.id] === player.id) {
          delete room.wardrobesOccupied[wardrobe.id];
        }
        const exitPos = getWardrobeFrontPosition(wardrobe);
        const resolved = resolveCircleCollisions(exitPos.x, exitPos.z, PLAYER_RADIUS, room.doors);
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
      if (dist > WARDROBE_INTERACT_DIST + 0.6) return;

      player.hidingInWardrobeId = wardrobe.id;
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
  }
}

// Fixed-timestep broadcast + idle decay simulation loop (30 Hz)
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    // Trigger synchronized mid-round song once for everyone in the room
    if (
      room.phase === 'exploring' &&
      room.songTriggerAt !== null &&
      now >= room.songTriggerAt
    ) {
      room.songTriggerAt = null;
      room.songStartedAt = now;
      broadcast(room, { type: 'round:song', startedAt: now, url: ROUND_SONG_URL });
    }

    if (room.phase !== 'exploring' && !room.dirtyTick) continue;

    let anyChanged = room.dirtyTick;
    room.dirtyTick = false;

    for (const p of room.players.values()) {
      if (p.hidingInWardrobeId) continue;

      // If client stopped sending input packets temporarily, gracefully decelerate & apply gravity
      if (now - p.lastInputAt > 140 && (p.moving || !p.grounded || Math.abs(p.vx) > 0.02 || Math.abs(p.vz) > 0.02)) {
        stepPlayerPhysics(
          p,
          { moveX: 0, moveZ: 0, yaw: p.yaw, sprint: false, jumpPressed: false },
          TICK_DT,
          room.doors,
        );
        anyChanged = true;
      }
    }

    if (anyChanged) {
      const players = Array.from(room.players.values()).map(toPlayerSnapshot);
      broadcast(room, { type: 'world:tick', t: now, players });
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
