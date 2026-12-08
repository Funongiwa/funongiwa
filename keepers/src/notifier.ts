import Redis from 'ioredis';
import { z } from 'zod';
import { EventDeduplicator } from './lib/safety.js';

export const NOTIFY_REDIS_CHANNEL = 'funongiwa:notify';

const NotifyPayloadSchema = z.object({
  eventId: z.string().min(1),
  category: z.enum(['graduation', 'health', 'buyback', 'rewards', 'trades']),
  token: z.string().min(1),
  summary: z.string().min(1),
});

export interface IndexedEventNotification {
  eventId: string;
  category: 'graduation' | 'health' | 'buyback' | 'rewards' | 'trades';
  token: string;
  summary: string;
}

export interface NotificationSubscriber {
  account: string;
  channel: 'telegram' | 'email' | 'push';
  target: string;
  categories: readonly string[];
}

export interface NotificationSender {
  send(sub: NotificationSubscriber, event: IndexedEventNotification): Promise<void>;
}

export interface MultiChannelSenderConfig {
  telegramBotToken?: string;
  emailWebhookUrl?: string;
  emailWebhookKey?: string;
  pushWebhookUrl?: string;
  pushWebhookKey?: string;
  dryRun?: boolean;
  fetchImpl?: typeof fetch;
}

/**
 * Multi-channel notification dispatcher supporting Telegram Bot API,
 * Email HTTP webhook, and Web Push HTTP webhook (Section 9).
 */
export class MultiChannelSender implements NotificationSender {
  private readonly fetchFn: typeof fetch;

  constructor(private readonly cfg: MultiChannelSenderConfig) {
    this.fetchFn = cfg.fetchImpl ?? fetch;
  }

  async send(sub: NotificationSubscriber, event: IndexedEventNotification): Promise<void> {
    if (this.cfg.dryRun) {
      console.log(`[notifier dry-run] ${sub.channel} -> ${sub.target}: ${event.summary}`);
      return;
    }

    if (sub.channel === 'telegram') {
      if (!this.cfg.telegramBotToken) return;
      const url = `https://api.telegram.org/bot${this.cfg.telegramBotToken}/sendMessage`;
      const res = await this.fetchFn(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: sub.target, text: event.summary }),
      });
      if (!res.ok) throw new Error(`Telegram send failed (${res.status})`);
      return;
    }

    if (sub.channel === 'email') {
      if (!this.cfg.emailWebhookUrl) return;
      const res = await this.fetchFn(this.cfg.emailWebhookUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(this.cfg.emailWebhookKey
            ? { Authorization: `Bearer ${this.cfg.emailWebhookKey}` }
            : {}),
        },
        body: JSON.stringify({
          to: sub.target,
          subject: `FunOnGiwa ${event.category} alert`,
          text: event.summary,
          token: event.token,
        }),
      });
      if (!res.ok) throw new Error(`Email webhook failed (${res.status})`);
      return;
    }

    if (sub.channel === 'push') {
      if (!this.cfg.pushWebhookUrl) return;
      const res = await this.fetchFn(this.cfg.pushWebhookUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(this.cfg.pushWebhookKey
            ? { Authorization: `Bearer ${this.cfg.pushWebhookKey}` }
            : {}),
        },
        body: JSON.stringify({
          subscription: sub.target,
          title: `FunOnGiwa (${event.category})`,
          body: event.summary,
          token: event.token,
        }),
      });
      if (!res.ok) throw new Error(`Push webhook failed (${res.status})`);
    }
  }
}

export class NotifierWorker {
  private readonly dedupe = new EventDeduplicator();

  constructor(private readonly sender: NotificationSender) {}

  async process(
    event: IndexedEventNotification,
    subscribers: readonly NotificationSubscriber[],
  ): Promise<number> {
    if (!this.dedupe.markIfNew(event.eventId)) return 0;

    let sent = 0;
    for (const sub of subscribers) {
      if (!sub.categories.includes(event.category)) continue;
      await this.sender.send(sub, event);
      sent += 1;
    }
    return sent;
  }
}

export function startNotifierSubscriber(
  redisUrl: string,
  fetchSubscribers: (category: string) => Promise<NotificationSubscriber[]>,
  worker: NotifierWorker,
): Redis {
  const sub = new Redis(redisUrl, { maxRetriesPerRequest: null });
  sub.on('error', (err) => {
    console.error('[notifier] Redis subscriber error:', err.message);
  });
  sub.on('message', (channel, raw) => {
    if (channel !== NOTIFY_REDIS_CHANNEL) return;
    void (async () => {
      try {
        const parsed = NotifyPayloadSchema.safeParse(JSON.parse(raw));
        if (!parsed.success) return;
        const subscribers = await fetchSubscribers(parsed.data.category);
        await worker.process(parsed.data, subscribers);
      } catch (err) {
        console.error('[notifier] delivery failed:', err);
      }
    })();
  });
  void sub.subscribe(NOTIFY_REDIS_CHANNEL);
  return sub;
}
