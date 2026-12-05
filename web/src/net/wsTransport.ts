import type {
  GameTransport,
  TransportClientMsg,
  TransportServerMsg,
} from './transport';

const BACKOFF_MS = [500, 1000, 2000, 4000, 8000];
const PING_INTERVAL_MS = 25_000;

export interface WsTransportOptions {
  url?: string;
  name: string;
  character: string;
  sessionToken?: string | null;
  onStatus?: (status: 'disconnected' | 'connecting' | 'connected' | 'reconnecting') => void;
  onInitialOpen?: (transport: WsTransport) => void;
}

export class WsTransport implements GameTransport {
  readonly mode = 'multiplayer' as const;
  private ws: WebSocket | null = null;
  private listeners = new Set<(msg: TransportServerMsg) => void>();
  private opts: WsTransportOptions;
  private closed = false;
  private attempt = 0;
  private hasOpenedOnce = false;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingQueue: TransportClientMsg[] = [];
  private sessionToken: string | null;
  private onVisChange: () => void;

  constructor(opts: WsTransportOptions) {
    this.opts = opts;
    this.sessionToken = opts.sessionToken ?? null;
    this.onVisChange = () => {
      if (typeof document !== 'undefined' && !document.hidden && !this.closed) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
          this.scheduleReconnect(true);
        } else {
          this.send({ type: 'game.resync' });
        }
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisChange);
    }
    // Defer socket open until caller finishes subscribing via onMessage()
    queueMicrotask(() => {
      if (!this.closed) this.connect();
    });
  }

  private resolveUrl(): string {
    if (this.opts.url) return this.opts.url;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  private connect() {
    if (this.closed) return;
    this.opts.onStatus?.(this.hasOpenedOnce ? 'reconnecting' : 'connecting');

    const ws = new WebSocket(this.resolveUrl());
    this.ws = ws;

    ws.onopen = () => {
      this.attempt = 0;
      const firstOpen = !this.hasOpenedOnce;
      this.hasOpenedOnce = true;
      this.opts.onStatus?.('connected');

      // Send hello first to establish or resume session
      this.rawSend({
        type: 'hello',
        payload: {
          name: this.opts.name,
          character: this.opts.character,
          ...(this.sessionToken ? { sessionToken: this.sessionToken } : {}),
        },
      });

      if (firstOpen) {
        this.opts.onInitialOpen?.(this);
      }

      // Flush any queued messages
      while (this.pendingQueue.length > 0) {
        const next = this.pendingQueue.shift()!;
        this.rawSend(next);
      }

      this.clearPing();
      this.pingTimer = setInterval(() => {
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.rawSend({ type: 'ping' });
        }
      }, PING_INTERVAL_MS);
    };

    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data)) as TransportServerMsg;
        if (parsed.type === 'welcome' && parsed.payload.sessionToken) {
          this.sessionToken = parsed.payload.sessionToken;
        }
        for (const cb of this.listeners) {
          cb(parsed);
        }
      } catch {
        // ignore malformed server frame
      }
    };

    ws.onclose = () => {
      this.clearPing();
      if (!this.closed) {
        this.scheduleReconnect(false);
      }
    };

    ws.onerror = () => {
      // onclose will trigger backoff reconnect
    };
  }

  private scheduleReconnect(immediate: boolean) {
    if (this.closed) return;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.opts.onStatus?.('reconnecting');
    const base = BACKOFF_MS[Math.min(this.attempt, BACKOFF_MS.length - 1)];
    const jitter = Math.floor(Math.random() * 250);
    const delay = immediate ? 100 : base + jitter;
    this.attempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private clearPing() {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private rawSend(msg: TransportClientMsg) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    // Strip client-only `player` field on game.action so server deserializes strictly
    if (msg.type === 'game.action') {
      this.ws.send(
        JSON.stringify({
          type: 'game.action',
          payload: {
            action: msg.payload.action,
            expectedVersion: msg.payload.expectedVersion,
          },
        }),
      );
      return;
    }
    this.ws.send(JSON.stringify(msg));
  }

  send(msg: TransportClientMsg): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.rawSend(msg);
    } else if (!this.closed) {
      this.pendingQueue.push(msg);
    }
  }

  onMessage(cb: (msg: TransportServerMsg) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  close(): void {
    this.closed = true;
    this.clearPing();
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisChange);
    }
    this.ws?.close();
    this.ws = null;
    this.listeners.clear();
    this.opts.onStatus?.('disconnected');
  }
}
