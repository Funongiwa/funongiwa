import type { Server as HttpServer } from 'node:http';
import Redis from 'ioredis';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';
import type { WsMessage } from '@funongiwa/sdk/types';

export const REALTIME_REDIS_CHANNEL = 'funongiwa:realtime';

const RedisPayloadSchema = z.object({
  channel: z.string().min(1).max(120),
  type: z.string().min(1).max(60),
  data: z.unknown(),
});

const ClientMsgSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('subscribe'),
    channels: z.array(z.string().min(1).max(120)).max(50),
    lastEventId: z.string().optional(),
  }),
  z.object({
    type: z.literal('unsubscribe'),
    channels: z.array(z.string().min(1).max(120)).max(50),
  }),
  z.object({ type: z.literal('pong') }),
]);

interface ClientState {
  socket: WebSocket;
  channels: Set<string>;
  alive: boolean;
}

const MAX_REPLAY_PER_CHANNEL = 100;
const HEARTBEAT_MS = 20_000;

export class RealtimeHub {
  private clients = new Set<ClientState>();
  private replay = new Map<string, WsMessage[]>();
  private seq = 0;
  private wss: WebSocketServer | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private redisSub: Redis | null = null;

  attachRedis(redisUrl: string): void {
    this.redisSub = new Redis(redisUrl, { maxRetriesPerRequest: null });
    this.redisSub.on('error', (err) => {
      console.error('[ws] Redis subscriber error:', err.message);
    });
    this.redisSub.on('message', (channel, raw) => {
      if (channel !== REALTIME_REDIS_CHANNEL) return;
      this.ingestRedisMessage(raw);
    });
    void this.redisSub.subscribe(REALTIME_REDIS_CHANNEL);
  }

  ingestRedisMessage(raw: string): boolean {
    try {
      const parsed = RedisPayloadSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) return false;
      this.publish(parsed.data.channel, parsed.data.type, parsed.data.data);
      return true;
    } catch {
      return false;
    }
  }

  attach(server: HttpServer): void {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.wss.on('connection', (socket) => {
      const state: ClientState = { socket, channels: new Set(), alive: true };
      this.clients.add(state);

      socket.on('pong', () => {
        state.alive = true;
      });

      socket.on('message', (raw) => {
        this.handleClientMessage(state, raw.toString());
      });

      socket.on('close', () => {
        this.clients.delete(state);
      });
    });

    this.heartbeatTimer = setInterval(() => {
      for (const client of this.clients) {
        if (!client.alive) {
          client.socket.terminate();
          this.clients.delete(client);
          continue;
        }
        client.alive = false;
        client.socket.ping();
      }
    }, HEARTBEAT_MS);
  }

  close(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.redisSub) {
      void this.redisSub.quit();
      this.redisSub = null;
    }
    this.wss?.close();
    this.clients.clear();
  }

  publish<T>(channel: string, type: string, data: T): WsMessage<T> {
    const normalized = channel.toLowerCase();
    const id = `${Date.now()}-${++this.seq}`;
    const msg: WsMessage<T> = { channel: normalized, type, id, data };

    let buf = this.replay.get(normalized);
    if (!buf) {
      buf = [];
      this.replay.set(normalized, buf);
    }
    buf.push(msg);
    if (buf.length > MAX_REPLAY_PER_CHANNEL) {
      buf.shift();
    }

    const serialized = JSON.stringify(msg);
    for (const client of this.clients) {
      if (client.channels.has(normalized) && client.socket.readyState === WebSocket.OPEN) {
        client.socket.send(serialized);
      }
    }
    return msg;
  }

  private handleClientMessage(client: ClientState, text: string): void {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(text);
    } catch {
      return;
    }
    const parsed = ClientMsgSchema.safeParse(parsedJson);
    if (!parsed.success) return;

    if (parsed.data.type === 'pong') {
      client.alive = true;
      return;
    }
    if (parsed.data.type === 'unsubscribe') {
      for (const ch of parsed.data.channels) {
        client.channels.delete(ch.toLowerCase());
      }
      return;
    }

    const subscribeMsg = parsed.data;
    if (subscribeMsg.type !== 'subscribe') return;

    const normalizedChannels: string[] = [];
    for (const rawCh of subscribeMsg.channels) {
      const ch = rawCh.toLowerCase();
      normalizedChannels.push(ch);
      client.channels.add(ch);
      if (subscribeMsg.lastEventId) {
        const buf = this.replay.get(ch);
        if (buf) {
          const idx = buf.findIndex((m) => m.id === subscribeMsg.lastEventId);
          const missed = idx >= 0 ? buf.slice(idx + 1) : [];
          for (const m of missed) {
            if (client.socket.readyState === WebSocket.OPEN) {
              client.socket.send(JSON.stringify(m));
            }
          }
        }
      }
    }
    if (client.socket.readyState === WebSocket.OPEN) {
      client.socket.send(JSON.stringify({ type: 'subscribed', channels: normalizedChannels }));
    }
  }
}
