import type { ClientMessage, ServerMessage } from '../shared/protocol';

export type ConnectionState = 'connecting' | 'connected' | 'disconnected';

function getWebSocketUrl(): string {
  return (window.location.protocol === 'https:' ? 'wss://' : 'ws://') + window.location.host + '/ws';
}

export class GameSocket {
  private ws: WebSocket | null = null;
  private onMessage: (msg: ServerMessage) => void;
  private onStatus: (status: ConnectionState) => void;
  private reconnectTimer: number | null = null;
  private closedManually = false;

  constructor(
    onMessage: (msg: ServerMessage) => void,
    onStatus: (status: ConnectionState) => void,
  ) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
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

    this.onStatus('connecting');
    const url = getWebSocketUrl();
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.onStatus('connected');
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
        this.reconnectTimer = window.setTimeout(() => this.connect(), 1500);
      }
    };

    ws.onerror = () => {
      // onclose handles status update & automatic reconnect
    };
  }

  createRoom(name: string): void {
    this.send({ type: 'room:create', name });
  }

  joinRoom(rawCode: string, name: string): void {
    const code = rawCode.trim().toUpperCase();
    this.send({ type: 'room:join', code, name });
  }

  leaveRoom(): void {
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
