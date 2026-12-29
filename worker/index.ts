import { DurableObject } from 'cloudflare:workers';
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
} from '../src/shared/houseMap.ts';
import {
  getModeDefinition,
  isValidModeSelection,
  resolveModeSelection,
  type GameModeId,
  type GameModeSelection,
  type SoundWaveEvent,
  type SoundWaveSource,
} from '../src/shared/modes/index.ts';
import { stepPlayerPhysics } from '../src/shared/movement.ts';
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
} from '../src/shared/protocol.ts';

export interface Env {
  ASSETS: Fetcher;
  GAME_ROOM: DurableObjectNamespace<GameRoom>;
  TURN_URLS?: string;
  TURN_USERNAME?: string;
  TURN_CREDENTIAL?: string;
  CF_TURN_KEY_ID?: string;
  CF_TURN_API_TOKEN?: string;
}

const TICK_RATE = 30;
const TICK_DT = 1 / TICK_RATE;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_REGEX = /^[A-Z0-9]{4,6}$/;
const MAX_MESSAGE_BYTES = 32768;
const RESERVE_TTL_MS = 60_000;

interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

const DEFAULT_STUN_SERVERS: IceServerConfig[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

async function buildIceServers(env: Env): Promise<{ iceServers: IceServerConfig[]; hasTurn: boolean }> {
  const iceServers: IceServerConfig[] = [...DEFAULT_STUN_SERVERS];
  let hasTurn = false;

  // Option 1: Cloudflare Calls / Realtime short-lived TURN credentials (kept strictly server-side)
  if (env.CF_TURN_KEY_ID && env.CF_TURN_API_TOKEN) {
    try {
      const resp = await fetch(
        `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(env.CF_TURN_KEY_ID)}/credentials/generate-ice-servers`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${env.CF_TURN_API_TOKEN}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ ttl: 86400 }),
        },
      );
      if (resp.ok) {
        const data = (await resp.json()) as { iceServers?: IceServerConfig | IceServerConfig[] };
        const list = Array.isArray(data.iceServers)
          ? data.iceServers
          : data.iceServers
            ? [data.iceServers]
            : [];
        if (list.length > 0) {
          iceServers.push(...list);
          hasTurn = true;
        }
      }
    } catch {
      // Fall through cleanly to static TURN or STUN
    }
  }

  // Option 2: Static TURN credentials via Worker secrets (comma-separated TURN_URLS)
  if (!hasTurn && env.TURN_URLS && env.TURN_USERNAME && env.TURN_CREDENTIAL) {
    const urls = env.TURN_URLS.split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      iceServers.push({
        urls,
        username: env.TURN_USERNAME,
        credential: env.TURN_CREDENTIAL,
      });
      hasTurn = true;
    }
  }

  return { iceServers, hasTurn };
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

function randomInt(max: number): number {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return arr[0] % max;
}

function generateRoomCode(existing?: (code: string) => boolean): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      code += CODE_CHARS[randomInt(CODE_CHARS.length)];
    }
    if (!existing || !existing(code)) return code;
  }
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
    .slice(0, ROOM_CODE_LENGTH);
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

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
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
    tool: 'alarm',
    toolCharges: 2,
    emote: null,
    emoteUntil: 0,
    isSeeker: false,
    found: false,
    caught: false,
  };
}

function toRoomSnapshot(room: ServerRoom): RoomSnapshot {
  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    mapId: 'house',
    modeSelection: room.modeSelection,
    activeMode: room.activeMode,
    toolsEnabled: true,
    monsterEnabled: false,
    monster: null,
    blackout: false,
    players: Array.from(room.players.values()).map(toPlayerSnapshot),
    doors: { ...room.doors },
    wardrobesOccupied: { ...room.wardrobesOccupied },
    brokenProps: [],
    bananas: [],
    keys: [],
    keysCollected: 0,
    keysRequired: 0,
    generators: [],
    generatorsOn: 0,
    generatorsRequired: 0,
    toolPickups: [],
    puzzles: [],
    seekerId: null,
    hideSeekPhase: null,
    hideSeekEndsAt: null,
    exitUnlocked: true,
    endSummary: null,
  };
}

/**
 * SQLite-backed Durable Object managing authoritative 30 Hz game rooms and WebSockets.
 * Each room code maps deterministically to one DO instance via idFromName(code).
 */
export class GameRoom extends DurableObject<Env> {
  private rooms = new Map<string, ServerRoom>();
  private clientRoomMap = new Map<WebSocket, { roomCode: string; playerId: string }>();
  private wsAssignedCode = new Map<WebSocket, string>();
  private emptyRoomTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private reservedCode: string | null = null;
  private reservedUntil = 0;
  private tickInterval: ReturnType<typeof setInterval> | null = null;
  private schemaReady = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }

  private ensureSchema(): void {
    if (this.schemaReady) return;
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS room_meta (
        code TEXT PRIMARY KEY,
        phase TEXT NOT NULL,
        mode_selection TEXT NOT NULL,
        active_mode TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `);
    this.schemaReady = true;
  }

  private persistRoomMeta(room: ServerRoom): void {
    try {
      this.ensureSchema();
      this.ctx.storage.sql.exec(
        `INSERT INTO room_meta (code, phase, mode_selection, active_mode, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(code) DO UPDATE SET
           phase = excluded.phase,
           mode_selection = excluded.mode_selection,
           active_mode = excluded.active_mode,
           updated_at = excluded.updated_at`,
        room.code,
        room.phase,
        room.modeSelection,
        room.activeMode,
        Date.now(),
      );
    } catch {
      // Non-fatal: in-memory simulation remains authoritative
    }
  }

  private deleteRoomMeta(code: string): void {
    try {
      this.ensureSchema();
      this.ctx.storage.sql.exec(`DELETE FROM room_meta WHERE code = ?`, code);
    } catch {
      // Ignore cleanup errors
    }
  }

  private isReservedActive(): boolean {
    if (this.reservedCode && Date.now() > this.reservedUntil) {
      this.reservedCode = null;
      this.reservedUntil = 0;
    }
    return Boolean(this.reservedCode);
  }

  private startTickLoop(): void {
    if (this.tickInterval !== null) return;
    this.tickInterval = setInterval(() => {
      this.runTick();
    }, Math.round(1000 / TICK_RATE));
  }

  private stopTickLoopIfIdle(): void {
    if (this.rooms.size === 0 && this.tickInterval !== null) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  private sendJson(ws: WebSocket, msg: ServerMessage): void {
    try {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(msg));
      }
    } catch {
      // Socket closed mid-send; close handler will clean up
    }
  }

  private broadcast(room: ServerRoom, msg: ServerMessage, excludeId?: string): void {
    const payload = JSON.stringify(msg);
    for (const p of room.players.values()) {
      if (excludeId && p.id === excludeId) continue;
      try {
        if (p.ws.readyState === WebSocket.OPEN) {
          p.ws.send(payload);
        }
      } catch {
        // Ignore stale socket errors
      }
    }
  }

  private emitSoundWave(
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
    this.broadcast(room, { type: 'sound:wave', wave });
  }

  private runTick(): void {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      // Trigger synchronized mid-round song once for everyone in the room
      if (
        room.phase === 'exploring' &&
        room.songTriggerAt !== null &&
        now >= room.songTriggerAt
      ) {
        room.songTriggerAt = null;
        room.songStartedAt = now;
        this.broadcast(room, { type: 'round:song', startedAt: now, url: ROUND_SONG_URL });
      }

      if (room.phase !== 'exploring' && !room.dirtyTick) continue;

      let anyChanged = room.dirtyTick;
      room.dirtyTick = false;

      for (const p of room.players.values()) {
        if (p.hidingInWardrobeId) continue;

        // If client stopped sending input packets temporarily, gracefully decelerate & apply gravity
        if (
          now - p.lastInputAt > 140 &&
          (p.moving || !p.grounded || Math.abs(p.vx) > 0.02 || Math.abs(p.vz) > 0.02)
        ) {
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
        this.broadcast(room, { type: 'world:tick', t: now, players });
      }
    }
  }

  private clearEmptyRoomTimer(code: string): void {
    const existing = this.emptyRoomTimers.get(code);
    if (existing !== undefined) {
      clearTimeout(existing);
      this.emptyRoomTimers.delete(code);
    }
  }

  private removeClientFromRoom(ws: WebSocket, immediateCleanup = false): void {
    const ref = this.clientRoomMap.get(ws);
    if (!ref) return;
    this.clientRoomMap.delete(ws);

    const room = this.rooms.get(ref.roomCode);
    if (!room) return;

    const player = room.players.get(ref.playerId);
    if (player?.hidingInWardrobeId) {
      const wid = player.hidingInWardrobeId;
      if (room.wardrobesOccupied[wid] === player.id) {
        delete room.wardrobesOccupied[wid];
        this.broadcast(room, { type: 'wardrobe:updated', wardrobeId: wid, playerId: null });
      }
    }

    room.players.delete(ref.playerId);

    if (room.players.size === 0) {
      if (immediateCleanup) {
        this.clearEmptyRoomTimer(room.code);
        this.rooms.delete(room.code);
        if (this.reservedCode === room.code) {
          this.reservedCode = null;
          this.reservedUntil = 0;
        }
        this.deleteRoomMeta(room.code);
        this.stopTickLoopIfIdle();
      } else {
        // Keep room alive briefly (20s) so a player with a dropped connection can rejoin
        this.clearEmptyRoomTimer(room.code);
        const timer = setTimeout(() => {
          this.emptyRoomTimers.delete(room.code);
          const current = this.rooms.get(room.code);
          if (current && current.players.size === 0) {
            this.rooms.delete(room.code);
            if (this.reservedCode === room.code) {
              this.reservedCode = null;
              this.reservedUntil = 0;
            }
            this.deleteRoomMeta(room.code);
            this.stopTickLoopIfIdle();
          }
        }, 20_000);
        this.emptyRoomTimers.set(room.code, timer);
      }
      return;
    }

    if (room.hostId === ref.playerId) {
      const next = room.players.values().next().value;
      if (next) room.hostId = next.id;
    }

    this.broadcast(room, { type: 'player:left', playerId: ref.playerId, hostId: room.hostId });
    room.dirtyTick = true;
  }

  private handleClientMessage(ws: WebSocket, raw: string): void {
    if (raw.length > MAX_MESSAGE_BYTES) {
      this.sendJson(ws, { type: 'error', message: 'الرسالة كبيرة جداً.' });
      return;
    }

    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      this.sendJson(ws, { type: 'error', message: 'رسالة غير صالحة.' });
      return;
    }

    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
      return;
    }

    if (msg.type === 'net:ping') {
      this.sendJson(ws, { type: 'net:pong', sentAt: msg.sentAt, serverTime: Date.now() });
      return;
    }

    if (msg.type === 'room:create') {
      this.removeClientFromRoom(ws);
      const assigned = this.wsAssignedCode.get(ws);
      const code =
        assigned && !this.rooms.has(assigned)
          ? assigned
          : generateRoomCode((c) => this.rooms.has(c));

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

      if (this.reservedCode === code) {
        this.reservedCode = null;
        this.reservedUntil = 0;
      }

      this.rooms.set(code, room);
      this.clientRoomMap.set(ws, { roomCode: code, playerId });
      this.persistRoomMeta(room);
      this.startTickLoop();
      this.sendJson(ws, { type: 'room:joined', selfId: playerId, snapshot: toRoomSnapshot(room) });
      return;
    }

    if (msg.type === 'room:join') {
      const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
      const room = this.rooms.get(code);
      if (!room) {
        this.sendJson(ws, { type: 'error', message: 'كود الأوضة غير موجود. تأكد من الكود وحاول تاني.' });
        return;
      }
      if (room.players.size >= MAX_PLAYERS) {
        this.sendJson(ws, { type: 'error', message: 'الأوضة ممتلئة (الحد الأقصى 6 لاعبين).' });
        return;
      }

      this.removeClientFromRoom(ws, true);
      this.clearEmptyRoomTimer(code);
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
      this.clientRoomMap.set(ws, { roomCode: code, playerId });
      this.startTickLoop();
      this.sendJson(ws, { type: 'room:joined', selfId: playerId, snapshot: toRoomSnapshot(room) });
      if (room.songStartedAt !== null && now - room.songStartedAt < ROUND_SONG_DURATION_MS) {
        this.sendJson(ws, { type: 'round:song', startedAt: room.songStartedAt, url: ROUND_SONG_URL });
      }
      this.broadcast(room, { type: 'player:joined', player: toPlayerSnapshot(player) }, playerId);
      return;
    }

    if (msg.type === 'room:leave') {
      this.removeClientFromRoom(ws, true);
      return;
    }

    const ref = this.clientRoomMap.get(ws);
    if (!ref) return;
    const room = this.rooms.get(ref.roomCode);
    if (!room) return;
    const player = room.players.get(ref.playerId);
    if (!player) return;

    switch (msg.type) {
      case 'room:setMode': {
        if (room.hostId !== player.id) return;
        if (!isValidModeSelection(msg.mode)) return;
        room.modeSelection = msg.mode;
        room.activeMode = msg.mode === 'random' ? room.activeMode : msg.mode;
        this.persistRoomMeta(room);
        this.broadcast(room, {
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
          this.persistRoomMeta(room);
          this.broadcast(room, { type: 'room:state', snapshot: toRoomSnapshot(room) });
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
        this.emitSoundWave(room, 'voice', player.x, 1.35, player.z, scaled, player.id);
        break;
      }

      case 'rtc:offer': {
        if (typeof msg.targetId !== 'string' || !msg.sdp || typeof msg.sdp !== 'object') return;
        const target = room.players.get(msg.targetId);
        if (target && target.id !== player.id) {
          this.sendJson(target.ws, { type: 'rtc:offer', fromId: player.id, sdp: msg.sdp });
        }
        break;
      }

      case 'rtc:answer': {
        if (typeof msg.targetId !== 'string' || !msg.sdp || typeof msg.sdp !== 'object') return;
        const target = room.players.get(msg.targetId);
        if (target && target.id !== player.id) {
          this.sendJson(target.ws, { type: 'rtc:answer', fromId: player.id, sdp: msg.sdp });
        }
        break;
      }

      case 'rtc:ice': {
        if (typeof msg.targetId !== 'string' || !msg.candidate || typeof msg.candidate !== 'object') return;
        const target = room.players.get(msg.targetId);
        if (target && target.id !== player.id) {
          this.sendJson(target.ws, { type: 'rtc:ice', fromId: player.id, candidate: msg.candidate });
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
                this.emitSoundWave(room, 'sprint', player.x, 0.12, player.z, 0.88, player.id);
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
        this.broadcast(room, { type: 'door:updated', doorId: door.id, open: nextOpen });
        this.emitSoundWave(room, 'door', door.x, 1.0, door.z, 1.0, player.id);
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
          this.broadcast(room, { type: 'wardrobe:updated', wardrobeId: wardrobe.id, playerId: null });
          return;
        }

        if (player.hidingInWardrobeId) return;
        if (room.wardrobesOccupied[wardrobe.id]) {
          this.sendJson(ws, { type: 'error', message: 'الدولاب مشغول بالفعل.' });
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
        this.broadcast(room, { type: 'wardrobe:updated', wardrobeId: wardrobe.id, playerId: player.id });
        break;
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Internal status check (called by Worker for /api/rooms/:code & unique code generation)
    if (url.pathname === '/status') {
      const code = (url.searchParams.get('code') || '').trim().toUpperCase();
      const room = code ? this.rooms.get(code) : undefined;
      const reserved = Boolean(code && this.isReservedActive() && this.reservedCode === code);
      return jsonResponse({
        exists: Boolean(room),
        reserved,
        count: room ? room.players.size : 0,
        max: MAX_PLAYERS,
      });
    }

    // Internal reservation to guarantee unique room codes across concurrent creates
    if (url.pathname === '/reserve' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as { code?: string };
      const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
      if (!ROOM_CODE_REGEX.test(code)) {
        return jsonResponse({ ok: false }, 400);
      }
      if (this.rooms.has(code) || (this.isReservedActive() && this.reservedCode === code)) {
        return jsonResponse({ ok: false, reason: 'taken' }, 409);
      }
      this.reservedCode = code;
      this.reservedUntil = Date.now() + RESERVE_TTL_MS;
      return jsonResponse({ ok: true, code });
    }

    // WebSocket upgrade for /ws
    const upgradeHeader = request.headers.get('Upgrade');
    if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const assignedCodeRaw = (request.headers.get('X-Room-Code') || '').trim().toUpperCase();
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    if (ROOM_CODE_REGEX.test(assignedCodeRaw)) {
      this.wsAssignedCode.set(server, assignedCodeRaw);
    }

    server.addEventListener('message', (event) => {
      const raw =
        typeof event.data === 'string'
          ? event.data
          : new TextDecoder().decode(event.data);
      if (raw) this.handleClientMessage(server, raw);
    });

    const cleanup = () => {
      this.wsAssignedCode.delete(server);
      this.removeClientFromRoom(server);
    };
    server.addEventListener('close', cleanup);
    server.addEventListener('error', cleanup);

    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Health endpoint
    if (url.pathname === '/api/health') {
      return jsonResponse({ ok: true, runtime: 'cloudflare-workers' });
    }

    // ICE servers (STUN + optional TURN credentials kept strictly server-side)
    if (url.pathname === '/api/ice' && request.method === 'GET') {
      const result = await buildIceServers(env);
      return jsonResponse(result);
    }

    // Allocate a guaranteed-unique room code backed by its own Durable Object
    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      for (let attempt = 0; attempt < 20; attempt++) {
        const code = generateRoomCode();
        const id = env.GAME_ROOM.idFromName(code);
        const stub = env.GAME_ROOM.get(id);
        const res = await stub.fetch('https://do/reserve', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code }),
        });
        if (res.ok) {
          return jsonResponse({ code }, 201);
        }
      }
      return jsonResponse({ error: 'تعذر إنشاء كود أوضة، حاول تاني.' }, 503);
    }

    // Check if a room exists and has capacity before opening WebSocket
    if (url.pathname.startsWith('/api/rooms/') && request.method === 'GET') {
      const code = url.pathname.slice('/api/rooms/'.length).trim().toUpperCase();
      if (!ROOM_CODE_REGEX.test(code)) {
        return jsonResponse({ exists: false, count: 0, max: MAX_PLAYERS });
      }
      const id = env.GAME_ROOM.idFromName(code);
      const stub = env.GAME_ROOM.get(id);
      const res = await stub.fetch(`https://do/status?code=${encodeURIComponent(code)}`);
      const data = await res.json();
      return jsonResponse(data);
    }

    // WebSocket upgrade routed directly to the Durable Object
    if (url.pathname === '/ws' || url.pathname.startsWith('/ws/')) {
      const upgradeHeader = request.headers.get('Upgrade');
      if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket upgrade', { status: 426 });
      }

      const rawRoom = (url.searchParams.get('room') || '').trim().toUpperCase();
      const hasRoom = ROOM_CODE_REGEX.test(rawRoom);
      const doName = hasRoom ? rawRoom : '__DEFAULT__';
      const id = env.GAME_ROOM.idFromName(doName);
      const stub = env.GAME_ROOM.get(id);

      if (hasRoom) {
        const headers = new Headers(request.headers);
        headers.set('X-Room-Code', rawRoom);
        return stub.fetch(new Request(request, { headers }));
      }
      return stub.fetch(request);
    }

    // Static assets + SPA fallback
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
