// /api/live WebSocket client (API.md §5): JSON messages, reconnect with
// exponential backoff, keep-alive pings, and a "reconnected" callback so the
// stores can re-fetch what was missed while disconnected.

import { LIVE_PATH, LiveCloseCode } from "@flowbat/core/api";
import type { LiveClientMessage, LiveServerMessage } from "@flowbat/core/api";

export type LiveStatus = "idle" | "connecting" | "open" | "closed";

export interface LiveHandlers {
  onMessage: (message: LiveServerMessage) => void;
  /** Called on every successful (re)connection after the first one. */
  onReconnect?: () => void;
  /** The server closed with 4401 (no or ended session). No reconnect follows. */
  onUnauthorized?: () => void;
  onStatus?: (status: LiveStatus) => void;
}

export interface LiveOptions {
  url?: string;
  /** WebSocket constructor (tests inject a fake). */
  WebSocketImpl?: typeof WebSocket;
  minDelayMs?: number;
  maxDelayMs?: number;
  pingIntervalMs?: number;
}

export function liveUrl(location: Pick<Location, "protocol" | "host"> = window.location): string {
  return (location.protocol === "https:" ? "wss://" : "ws://") + location.host + LIVE_PATH;
}

export class LiveConnection {
  private socket: WebSocket | null = null;
  private attempts = 0;
  private everOpened = false;
  private stopped = true;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  status: LiveStatus = "idle";

  constructor(
    private readonly handlers: LiveHandlers,
    private readonly options: LiveOptions = {},
  ) {}

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.everOpened = false;
    this.attempts = 0;
    this.open();
  }

  stop(): void {
    this.stopped = true;
    this.clearTimers();
    const socket = this.socket;
    this.socket = null;
    if (socket && socket.readyState <= 1) socket.close(1000);
    this.setStatus("closed");
  }

  send(message: LiveClientMessage): void {
    if (this.socket?.readyState === 1) this.socket.send(JSON.stringify(message));
  }

  /** Backoff for the n-th consecutive failed attempt: min * 2^n, capped, with ±20% jitter. */
  static backoff(attempt: number, min = 1000, max = 30000, random: () => number = Math.random): number {
    const base = Math.min(max, min * 2 ** attempt);
    return Math.round(base * (0.8 + 0.4 * random()));
  }

  private setStatus(status: LiveStatus): void {
    this.status = status;
    this.handlers.onStatus?.(status);
  }

  private clearTimers(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.reconnectTimer = null;
    this.pingTimer = null;
  }

  private open(): void {
    const Impl = this.options.WebSocketImpl ?? WebSocket;
    this.setStatus("connecting");
    let socket: WebSocket;
    try {
      socket = new Impl(this.options.url ?? liveUrl());
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.attempts = 0;
      this.setStatus("open");
      if (this.everOpened) this.handlers.onReconnect?.();
      this.everOpened = true;
      const interval = this.options.pingIntervalMs ?? 25000;
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => this.send({ type: "ping" }), interval);
    };
    socket.onmessage = (event: MessageEvent) => {
      if (this.socket !== socket) return;
      let message: LiveServerMessage;
      try {
        message = JSON.parse(String(event.data)) as LiveServerMessage;
      } catch {
        return;
      }
      this.handlers.onMessage(message);
    };
    socket.onclose = (event: CloseEvent) => {
      if (this.socket !== socket) return;
      this.socket = null;
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = null;
      this.setStatus("closed");
      if (event.code === LiveCloseCode.Unauthorized) {
        this.stopped = true;
        this.handlers.onUnauthorized?.();
        return;
      }
      this.scheduleReconnect();
    };
    socket.onerror = () => {
      // onclose follows and schedules the reconnect.
    };
  }

  private scheduleReconnect(): void {
    if (this.stopped) return;
    const delay = LiveConnection.backoff(this.attempts, this.options.minDelayMs, this.options.maxDelayMs);
    this.attempts++;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.stopped) this.open();
    }, delay);
  }
}
