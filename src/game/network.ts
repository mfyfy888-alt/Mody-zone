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
  private onError?: (reason: string) => void;
  private reconnectTimer: number | null = null;
  private closedManually = false;
  private activeSession: RoomSession | null = null;
  private pendingRejoin = false;
  private pendingRoomAction: ClientMessage | null = null;
  private connectingSince = 0;

  constructor(
    onMessage: (msg: ServerMessage) => void,
    onStatus: (status: ConnectionState) => void,
    onError?: (reason: string) => void,
  ) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.onError = onError;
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

  connect(force = false): void {
    this.closedManually = false;
    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN && !force) {
        return;
      }
      if (this.ws.readyState === WebSocket.CONNECTING) {
        const stalled = Date.now() - this.connectingSince > 3500;
        if (!force && !stalled) {
          return;
        }
      }
      const old = this.ws;
      this.ws = null;
      try {
        old.close();
      } catch {
        // ignore close error
      }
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
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.connectingSince = 0;
      this.onStatus('disconnected');
      this.onError?.('تعذر فتح اتصال مباشر بالسيرفر على هذا المتصفح.');
      this.reconnectTimer = window.setTimeout(() => this.connect(), 1500);
      return;
    }
    this.ws = ws;
    this.connectingSince = Date.now();

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.connectingSince = 0;
      this.onStatus('connected');

      // Prefer explicit user tap action (create/join) over auto-rejoin
      if (this.pendingRoomAction) {
        const msg = this.pendingRoomAction;
        this.pendingRoomAction = null;
        this.pendingRejoin = false;
        try {
          ws.send(JSON.stringify(msg));
        } catch {
          this.pendingRoomAction = msg;
        }
        return;
      }

      // Auto-rejoin previous room with the same name after a drop or reload
      if (this.pendingRejoin && this.activeSession && this.activeSession.code) {
        const { code, name } = this.activeSession;
        this.pendingRejoin = false;
        try {
          ws.send(JSON.stringify({ type: 'room:join', code, name }));
        } catch {
          // ignore send error on closing socket
        }
      }
    };

    ws.onmessage = (event) => {
      if (this.ws !== ws) return;
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        // Ignore malformed JSON messages
        return;
      }
      try {
        this.onMessage(msg);
      } catch (err) {
        console.error('Failed to handle server message:', msg?.type, err);
        this.onError?.('حصل خطأ أثناء الدخول للأوضة، جرّب تاني.');
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.connectingSince = 0;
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
      try {
        this.ws.send(JSON.stringify(msg));
        return;
      } catch {
        // Fall through to reconnect & queue
      }
    }
    this.pendingRoomAction = msg;
    const forceReset = Boolean(
      this.ws &&
        this.ws.readyState === WebSocket.CONNECTING &&
        Date.now() - this.connectingSince > 2500,
    );
    this.connect(forceReset);
  }

  joinRoom(rawCode: string, name: string, tool?: DefenseToolId): void {
    const code = rawCode.trim().toUpperCase();
    const clean = name.trim() || 'لاعب';
    this.setActiveSession(code, clean);
    this.pendingRejoin = false;
    const msg: ClientMessage = { type: 'room:join', code, name: clean, tool };
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.pendingRoomAction = null;
      try {
        this.ws.send(JSON.stringify(msg));
        return;
      } catch {
        // Fall through to reconnect & queue
      }
    }
    this.pendingRoomAction = msg;
    const forceReset = Boolean(
      this.ws &&
        this.ws.readyState === WebSocket.CONNECTING &&
        Date.now() - this.connectingSince > 2500,
    );
    this.connect(forceReset);
  }

  leaveRoom(): void {
    this.pendingRoomAction = null;
    this.clearActiveSession();
    this.send({ type: 'room:leave' });
  }

  send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(msg));
      } catch {
        // Ignore send errors on closing socket
      }
    }
  }

  disconnect(): void {
    this.closedManually = true;
    this.connectingSince = 0;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      try {
        old.close();
      } catch {
        // ignore close error
      }
    }
  }
}
