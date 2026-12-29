import type { ClientMessage, DefenseToolId, ServerMessage } from '../shared/protocol';

export type ConnectionState = 'connecting' | 'connected' | 'disconnected';

interface RoomSession {
  code: string;
  name: string;
}

const SESSION_KEY = 'mody_zone_last_room';

function getWebSocketUrl(): string {
  return (window.location.protocol === 'https:' ? 'wss://' : 'ws://') + window.location.host + '/ws';
}

function saveSession(session: RoomSession | null): void {
  try {
    if (session) {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } else {
      sessionStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Ignore restricted storage
  }
}

function loadSession(): RoomSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RoomSession>;
    if (typeof parsed.code === 'string' && parsed.code.length >= 4 && typeof parsed.name === 'string') {
      return { code: parsed.code.toUpperCase(), name: parsed.name };
    }
    return null;
  } catch {
    return null;
  }
}

export class GameSocket {
  private ws: WebSocket | null = null;
  private onMessage: (msg: ServerMessage) => void;
  private onStatus: (status: ConnectionState) => void;
  private reconnectTimer: number | null = null;
  private closedManually = false;
  private activeSession: RoomSession | null = null;
  private pendingRejoin = false;
  private pendingRoomAction: ClientMessage | null = null;

  constructor(
    onMessage: (msg: ServerMessage) => void,
    onStatus: (status: ConnectionState) => void,
  ) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
  }

  getActiveSession(): RoomSession | null {
    return this.activeSession;
  }

  setActiveSession(code: string, name: string): void {
    this.activeSession = { code: code.trim().toUpperCase(), name: name.trim() || 'لاعب' };
    saveSession(this.activeSession);
  }

  clearActiveSession(): void {
    this.activeSession = null;
    this.pendingRejoin = false;
    saveSession(null);
  }

  connect(): void {
    this.closedManually = false;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    // Restore session across unexpected reloads/reconnects
    if (!this.activeSession) {
      const saved = loadSession();
      if (saved) {
        this.activeSession = saved;
        this.pendingRejoin = true;
      }
    }

    this.onStatus('connecting');
    const url = getWebSocketUrl();
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.onStatus('connected');

      // Prefer explicit user tap action (create/join) over auto-rejoin
      if (this.pendingRoomAction) {
        const msg = this.pendingRoomAction;
        this.pendingRoomAction = null;
        this.pendingRejoin = false;
        ws.send(JSON.stringify(msg));
        return;
      }

      // Auto-rejoin previous room with the same name after a drop or reload
      if (this.pendingRejoin && this.activeSession && this.activeSession.code) {
        const { code, name } = this.activeSession;
        this.pendingRejoin = false;
        ws.send(JSON.stringify({ type: 'room:join', code, name }));
      }
    };

    ws.onmessage = (event) => {
      if (this.ws !== ws) return;
      try {
        const msg = JSON.parse(String(event.data)) as ServerMessage;
        this.onMessage(msg);
      } catch {
        // Ignore malformed messages
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.onStatus('disconnected');
      if (!this.closedManually) {
        if (this.activeSession && this.activeSession.code) {
          this.pendingRejoin = true;
        }
        this.reconnectTimer = window.setTimeout(() => this.connect(), 1200);
      }
    };

    ws.onerror = () => {
      // onclose handles status update & automatic reconnect
    };
  }

  createRoom(name: string, tool?: DefenseToolId): void {
    const clean = name.trim() || 'لاعب';
    this.activeSession = { code: '', name: clean };
    this.pendingRejoin = false;
    const msg: ClientMessage = { type: 'room:create', name: clean, tool };
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.pendingRoomAction = null;
      this.ws.send(JSON.stringify(msg));
    } else {
      this.pendingRoomAction = msg;
      this.connect();
    }
  }

  joinRoom(rawCode: string, name: string, tool?: DefenseToolId): void {
    const code = rawCode.trim().toUpperCase();
    const clean = name.trim() || 'لاعب';
    this.setActiveSession(code, clean);
    this.pendingRejoin = false;
    const msg: ClientMessage = { type: 'room:join', code, name: clean, tool };
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.pendingRoomAction = null;
      this.ws.send(JSON.stringify(msg));
    } else {
      this.pendingRoomAction = msg;
      this.connect();
    }
  }

  leaveRoom(): void {
    this.pendingRoomAction = null;
    this.clearActiveSession();
    this.send({ type: 'room:leave' });
  }

  send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  disconnect(): void {
    this.closedManually = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.close();
    }
  }
}
