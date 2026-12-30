import { DurableObject } from 'cloudflare:workers';
import {
  MAX_PLAYERS,
  ROOM_CODE_LENGTH,
  ROUND_SONG_URL,
  type ClientMessage,
  type ServerMessage,
} from '../src/shared/protocol.ts';
import {
  EMPTY_ROOM_TTL_MS,
  TICK_DT,
  TICK_RATE,
  addPlayerToRoom,
  createSharedRoom,
  handleRoomMessage,
  isSongPlaying,
  releasePlayerWardrobe,
  roomNeedsTickLoop,
  stepRoomTick,
  toPlayerSnapshot,
  toRoomSnapshot,
  type RoomTransport,
  type SharedRoom,
} from '../src/shared/roomEngine.ts';

export interface Env {
  ASSETS: Fetcher;
  GAME_ROOM: DurableObjectNamespace<GameRoom>;
  TURN_URLS?: string;
  TURN_USERNAME?: string;
  TURN_CREDENTIAL?: string;
  CF_TURN_KEY_ID?: string;
  CF_TURN_API_TOKEN?: string;
}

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

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

/**
 * SQLite-backed Durable Object managing authoritative game rooms and WebSockets.
 * Uses the shared simulation engine (`src/shared/roomEngine.ts`) so local dev
 * (`server.ts`) and production (`worker/index.ts`) behave identically.
 *
 * Cloudflare Free Tier lifecycle:
 * - The 30 Hz simulation interval runs ONLY while at least one connected player
 *   is in an active exploring round or has a pending dirty tick; it stops
 *   immediately when idle, in lobby/ended, or when the room empties.
 * - Empty-room expiry cleanup uses a Durable Object alarm (`setAlarm`) instead
 *   of persistent polling or long-lived timers.
 * - SQLite writes happen ONLY on rare room meta transitions, never per tick.
 */
export class GameRoom extends DurableObject<Env> {
  private rooms = new Map<string, SharedRoom>();
  private clientRoomMap = new Map<WebSocket, { roomCode: string; playerId: string }>();
  private playerSockets = new Map<string, WebSocket>();
  private wsAssignedCode = new Map<WebSocket, string>();
  private emptyRoomExpiry = new Map<string, number>();
  private reservedCode: string | null = null;
  private reservedUntil = 0;
  private tickInterval: ReturnType<typeof setInterval> | null = null;
  private schemaReady = false;
  private readonly transport: RoomTransport;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.transport = {
      sendToPlayer: (playerId, msg) => {
        const ws = this.playerSockets.get(playerId);
        if (ws) this.sendJson(ws, msg);
      },
      broadcast: (room, msg, excludeId) => {
        this.broadcast(room, msg, excludeId);
      },
      onMetaChanged: (room) => {
        this.persistRoomMeta(room);
      },
    };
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

  private persistRoomMeta(room: SharedRoom): void {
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

  private cleanupAllEmptyRoomMeta(): void {
    try {
      this.ensureSchema();
      this.ctx.storage.sql.exec(`DELETE FROM room_meta`);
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

  private anyRoomNeedsTick(): boolean {
    for (const room of this.rooms.values()) {
      if (roomNeedsTickLoop(room)) return true;
    }
    return false;
  }

  private syncTickLoop(): void {
    if (this.anyRoomNeedsTick()) {
      if (this.tickInterval === null) {
        this.tickInterval = setInterval(() => {
          this.runTick();
        }, Math.round(1000 / TICK_RATE));
      }
    } else {
      this.stopTickLoop();
    }
  }

  private stopTickLoop(): void {
    if (this.tickInterval !== null) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  private scheduleNextAlarm(): void {
    let soonest: number | null = null;
    for (const ts of this.emptyRoomExpiry.values()) {
      if (soonest === null || ts < soonest) soonest = ts;
    }
    if (soonest !== null) {
      this.ctx.waitUntil(this.ctx.storage.setAlarm(soonest).catch(() => {}));
    } else {
      this.ctx.waitUntil(this.ctx.storage.deleteAlarm().catch(() => {}));
    }
  }

  private scheduleEmptyRoomExpiry(code: string): void {
    this.emptyRoomExpiry.set(code, Date.now() + EMPTY_ROOM_TTL_MS);
    this.scheduleNextAlarm();
  }

  private clearEmptyRoomExpiry(code: string): void {
    if (this.emptyRoomExpiry.delete(code)) {
      this.scheduleNextAlarm();
    }
  }

  private purgeRoom(code: string): void {
    this.emptyRoomExpiry.delete(code);
    this.rooms.delete(code);
    if (this.reservedCode === code) {
      this.reservedCode = null;
      this.reservedUntil = 0;
    }
    this.deleteRoomMeta(code);
  }

  /**
   * Durable Object alarm wakes once to clean up expired empty rooms even if
   * the instance hibernated or was evicted after players disconnected.
   */
  async alarm(): Promise<void> {
    const now = Date.now();
    for (const [code, expiresAt] of this.emptyRoomExpiry.entries()) {
      if (now >= expiresAt) {
        const room = this.rooms.get(code);
        if (!room || room.players.size === 0) {
          this.purgeRoom(code);
        } else {
          this.emptyRoomExpiry.delete(code);
        }
      }
    }

    if (this.rooms.size === 0) {
      this.stopTickLoop();
      this.cleanupAllEmptyRoomMeta();
    }

    if (this.emptyRoomExpiry.size > 0) {
      this.scheduleNextAlarm();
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

  private broadcast(room: SharedRoom, msg: ServerMessage, excludeId?: string): void {
    const payload = JSON.stringify(msg);
    for (const p of room.players.values()) {
      if (excludeId && p.id === excludeId) continue;
      const ws = this.playerSockets.get(p.id);
      if (!ws) continue;
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(payload);
        }
      } catch {
        // Ignore stale socket errors
      }
    }
  }

  private runTick(): void {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      if (roomNeedsTickLoop(room)) {
        stepRoomTick(room, TICK_DT, this.transport, now);
      }
    }
    // Automatically shut down the interval when all rooms are idle/lobby/ended/empty
    if (!this.anyRoomNeedsTick()) {
      this.stopTickLoop();
    }
  }

  private removeClientFromRoom(ws: WebSocket, immediateCleanup = false): void {
    const ref = this.clientRoomMap.get(ws);
    if (!ref) return;
    this.clientRoomMap.delete(ws);
    this.playerSockets.delete(ref.playerId);

    const room = this.rooms.get(ref.roomCode);
    if (!room) {
      this.syncTickLoop();
      return;
    }

    const player = room.players.get(ref.playerId);
    if (player) {
      releasePlayerWardrobe(room, player, this.transport);
    }

    room.players.delete(ref.playerId);

    if (room.players.size === 0) {
      room.dirtyTick = false;
      this.syncTickLoop();
      if (immediateCleanup) {
        this.purgeRoom(room.code);
        this.scheduleNextAlarm();
      } else {
        // Keep room state briefly (20s) for reconnects, cleaned up via DO alarm
        this.scheduleEmptyRoomExpiry(room.code);
      }
      return;
    }

    if (room.hostId === ref.playerId) {
      const next = room.players.values().next().value;
      if (next) room.hostId = next.id;
    }

    this.broadcast(room, {
      type: 'player:left',
      playerId: ref.playerId,
      hostId: room.hostId,
    });
    room.dirtyTick = true;
    this.syncTickLoop();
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

      const now = Date.now();
      const { room, host } = createSharedRoom(code, msg.name, msg.tool, now);

      if (this.reservedCode === code) {
        this.reservedCode = null;
        this.reservedUntil = 0;
      }

      this.clearEmptyRoomExpiry(code);
      this.rooms.set(code, room);
      this.clientRoomMap.set(ws, { roomCode: code, playerId: host.id });
      this.playerSockets.set(host.id, ws);
      this.persistRoomMeta(room);
      this.sendJson(ws, {
        type: 'room:joined',
        selfId: host.id,
        snapshot: toRoomSnapshot(room, now),
      });
      this.syncTickLoop();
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
      this.clearEmptyRoomExpiry(code);
      const now = Date.now();
      const player = addPlayerToRoom(room, msg.name, msg.tool, now);
      this.clientRoomMap.set(ws, { roomCode: code, playerId: player.id });
      this.playerSockets.set(player.id, ws);

      this.sendJson(ws, {
        type: 'room:joined',
        selfId: player.id,
        snapshot: toRoomSnapshot(room, now),
      });
      if (isSongPlaying(room, now) && room.songStartedAt !== null) {
        this.sendJson(ws, { type: 'round:song', startedAt: room.songStartedAt, url: ROUND_SONG_URL });
      }
      this.broadcast(
        room,
        { type: 'player:joined', player: toPlayerSnapshot(player, now) },
        player.id,
      );
      this.syncTickLoop();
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

    if (msg.type === 'rtc:offer') {
      if (typeof msg.targetId !== 'string' || !msg.sdp || typeof msg.sdp !== 'object') return;
      if (msg.targetId !== player.id && room.players.has(msg.targetId)) {
        this.transport.sendToPlayer(msg.targetId, {
          type: 'rtc:offer',
          fromId: player.id,
          sdp: msg.sdp,
        });
      }
      return;
    }

    if (msg.type === 'rtc:answer') {
      if (typeof msg.targetId !== 'string' || !msg.sdp || typeof msg.sdp !== 'object') return;
      if (msg.targetId !== player.id && room.players.has(msg.targetId)) {
        this.transport.sendToPlayer(msg.targetId, {
          type: 'rtc:answer',
          fromId: player.id,
          sdp: msg.sdp,
        });
      }
      return;
    }

    if (msg.type === 'rtc:ice') {
      if (typeof msg.targetId !== 'string' || !msg.candidate || typeof msg.candidate !== 'object') return;
      if (msg.targetId !== player.id && room.players.has(msg.targetId)) {
        this.transport.sendToPlayer(msg.targetId, {
          type: 'rtc:ice',
          fromId: player.id,
          candidate: msg.candidate,
        });
      }
      return;
    }

    handleRoomMessage(room, player, msg, this.transport);
    this.syncTickLoop();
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
