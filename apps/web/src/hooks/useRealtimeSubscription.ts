'use client';

import { useEffect, useRef } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import type { WsMessage } from '@funongiwa/sdk/types';
import { WS_URL } from '../lib/api.js';

export function useRealtimeSubscription(
  channels: readonly string[],
  queryClient: QueryClient,
  onMessage?: (msg: WsMessage) => void,
) {
  const key = channels.join(',');
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;

  useEffect(() => {
    if (!key || typeof WebSocket === 'undefined') return;
    let closed = false;
    let lastEventId: string | undefined;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      try {
        ws = new WebSocket(WS_URL);
      } catch {
        return;
      }
      ws.onopen = () => {
        ws?.send(
          JSON.stringify({
            type: 'subscribe',
            channels: key.split(','),
            ...(lastEventId ? { lastEventId } : {}),
          }),
        );
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as Partial<WsMessage>;
          if (!msg || typeof msg.channel !== 'string') return;
          if (msg.id) lastEventId = msg.id;
          onMessageRef.current?.(msg as WsMessage);
          if (msg.channel.startsWith('trades:') || msg.channel.startsWith('token:')) {
            const addr = msg.channel.split(':')[1]?.toLowerCase();
            if (addr) {
              void queryClient.invalidateQueries({
                predicate: (q) =>
                  ['token', 'activity', 'holders', 'candles'].includes(String(q.queryKey[0])) &&
                  String(q.queryKey[1] ?? '').toLowerCase() === addr,
              });
            }
          }
          if (msg.channel === 'feed:new' || msg.channel === 'feed:graduated') {
            void queryClient.invalidateQueries({ queryKey: ['tokens'] });
          }
        } catch {
          // ignore malformed frames
        }
      };
      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = setTimeout(connect, 4000);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [key, queryClient]);
}
