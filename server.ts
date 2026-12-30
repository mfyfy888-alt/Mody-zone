import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  MAX_PLAYERS,
  ROOM_CODE_LENGTH,
  ROUND_SONG_URL,
  type ClientMessage,
  type ServerMessage,
} from './src/shared/protocol.ts';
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
} from './src/shared/roomEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_MESSAGE_BYTES = 32768;

const rooms = new Map<string, SharedRoom>();
const clientRoomMap = new Map<WebSocket, { roomCode: string; playerId: string }>();
const playerSockets = new Map<string, WebSocket>();
const wsAssignedCode = new Map<WebSocket, string>();
const reservedCodes = new Map<string, number>();
const emptyRoomTimers = new Map<string, NodeJS.Timeout>();

function sendJson(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

const transport: RoomTransport = {
  sendToPlayer(playerId, msg) {
    const ws = playerSockets.get(playerId);
    if (ws) sendJson(ws, msg);
  },
  broadcast(room, msg, excludeId) {
    const payload = JSON.stringify(msg);
    for (const p of room.players.values()) {
      if (excludeId && p.id === excludeId) continue;
      const ws = playerSockets.get(p.id);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  },
};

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

function removeClientFromRoom(ws: WebSocket, immediateCleanup = false): void {
  const ref = clientRoomMap.get(ws);
  if (!ref) return;
  clientRoomMap.delete(ws);
  playerSockets.delete(ref.playerId);

  const room = rooms.get(ref.roomCode);
  if (!room) return;

  const player = room.players.get(ref.playerId);
  if (player) {
    releasePlayerWardrobe(room, player, transport);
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
      }, EMPTY_ROOM_TTL_MS);
      emptyRoomTimers.set(room.code, timer);
    }
    return;
  }

  if (room.hostId === ref.playerId) {
    const next = room.players.values().next().value;
    if (next) room.hostId = next.id;
  }

  transport.broadcast(room, {
    type: 'player:left',
    playerId: ref.playerId,
    hostId: room.hostId,
  });
  room.dirtyTick = true;
}

function handleClientMessage(ws: WebSocket, raw: string): void {
  if (raw.length > MAX_MESSAGE_BYTES) {
    sendJson(ws, { type: 'error', message: 'الرسالة كبيرة جداً.' });
    return;
  }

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

    const { room, host } = createSharedRoom(code, msg.name, msg.tool);
    rooms.set(code, room);
    clientRoomMap.set(ws, { roomCode: code, playerId: host.id });
    playerSockets.set(host.id, ws);
    sendJson(ws, { type: 'room:joined', selfId: host.id, snapshot: toRoomSnapshot(room) });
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
    const now = Date.now();
    const player = addPlayerToRoom(room, msg.name, msg.tool, now);
    clientRoomMap.set(ws, { roomCode: code, playerId: player.id });
    playerSockets.set(player.id, ws);

    sendJson(ws, { type: 'room:joined', selfId: player.id, snapshot: toRoomSnapshot(room, now) });
    if (isSongPlaying(room, now) && room.songStartedAt !== null) {
      sendJson(ws, { type: 'round:song', startedAt: room.songStartedAt, url: ROUND_SONG_URL });
    }
    transport.broadcast(
      room,
      { type: 'player:joined', player: toPlayerSnapshot(player, now) },
      player.id,
    );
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

  if (msg.type === 'rtc:offer') {
    if (typeof msg.targetId !== 'string' || !msg.sdp || typeof msg.sdp !== 'object') return;
    if (msg.targetId !== player.id && room.players.has(msg.targetId)) {
      transport.sendToPlayer(msg.targetId, { type: 'rtc:offer', fromId: player.id, sdp: msg.sdp });
    }
    return;
  }

  if (msg.type === 'rtc:answer') {
    if (typeof msg.targetId !== 'string' || !msg.sdp || typeof msg.sdp !== 'object') return;
    if (msg.targetId !== player.id && room.players.has(msg.targetId)) {
      transport.sendToPlayer(msg.targetId, { type: 'rtc:answer', fromId: player.id, sdp: msg.sdp });
    }
    return;
  }

  if (msg.type === 'rtc:ice') {
    if (typeof msg.targetId !== 'string' || !msg.candidate || typeof msg.candidate !== 'object') return;
    if (msg.targetId !== player.id && room.players.has(msg.targetId)) {
      transport.sendToPlayer(msg.targetId, { type: 'rtc:ice', fromId: player.id, candidate: msg.candidate });
    }
    return;
  }

  handleRoomMessage(room, player, msg, transport);
}

// Fixed-timestep simulation loop using the shared room engine
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (roomNeedsTickLoop(room)) {
      stepRoomTick(room, TICK_DT, transport, now);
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
