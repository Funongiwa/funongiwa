import Redis from 'ioredis';

export const REALTIME_REDIS_CHANNEL = 'funongiwa:realtime';
export const NOTIFY_REDIS_CHANNEL = 'funongiwa:notify';

export interface RealtimeBroadcastPayload {
  channel: string;
  type: string;
  data: unknown;
}

export interface NotifyBroadcastPayload {
  eventId: string;
  category: 'graduation' | 'health' | 'buyback' | 'rewards' | 'trades';
  token: string;
  summary: string;
}

let publisher: Redis | null = null;

function getPublisher(): Redis | null {
  const url = process.env['REDIS_URL'];
  if (!url) return null;
  if (!publisher) {
    publisher = new Redis(url, { maxRetriesPerRequest: 1, lazyConnect: true });
    publisher.on('error', () => {
      // Never block block-indexing if Redis is momentarily unavailable
    });
  }
  return publisher;
}

export async function publishRealtime(payload: RealtimeBroadcastPayload): Promise<void> {
  const pub = getPublisher();
  if (!pub) return;
  try {
    await pub.publish(REALTIME_REDIS_CHANNEL, JSON.stringify(payload));
  } catch {
    // Non-fatal: indexer remains authoritative in Postgres
  }
}

export async function publishNotify(payload: NotifyBroadcastPayload): Promise<void> {
  const pub = getPublisher();
  if (!pub) return;
  try {
    await pub.publish(NOTIFY_REDIS_CHANNEL, JSON.stringify(payload));
  } catch {
    // Non-fatal
  }
}
