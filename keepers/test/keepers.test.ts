import { describe, expect, it, vi } from 'vitest';
import { PARAMS } from '@funongiwa/config';
import {
  CircuitBreaker,
  clampRetentionStep,
  EventDeduplicator,
  NonceManager,
  PerTokenLock,
} from '../src/lib/safety.js';
import { isPokeEligible } from '../src/poke.js';
import { isBuybackEligible } from '../src/buyback.js';
import { isExpireEligible } from '../src/expire.js';
import { findNearGraduation } from '../src/graduate-watch.js';
import { MultiChannelSender, NotifierWorker } from '../src/notifier.js';
import { KeeperCandidateSource } from '../src/lib/candidates.js';

describe('@funongiwa/keepers safety and eligibility', () => {
  it('opens circuit breaker after 5 consecutive failures and resets on success', () => {
    const cb = new CircuitBreaker(5, 60_000);
    for (let i = 0; i < 4; i++) {
      expect(cb.recordFailure(1000)).toBe(false);
      expect(cb.isOpen(1000)).toBe(false);
    }
    expect(cb.recordFailure(1000)).toBe(true);
    expect(cb.isOpen(1000)).toBe(true);
    expect(cb.isOpen(61_001)).toBe(false);
    cb.recordSuccess();
    expect(cb.failureCount).toBe(0);
  });

  it('enforces per-token lock and sequential nonce manager', async () => {
    const lock = new PerTokenLock();
    expect(lock.tryAcquire('0xAbC')).toBe(true);
    expect(lock.tryAcquire('0xabc')).toBe(false);
    lock.release('0xABC');
    expect(lock.tryAcquire('0xabc')).toBe(true);

    const nm = new NonceManager(async () => 7);
    expect(await nm.allocate()).toBe(7);
    expect(await nm.allocate()).toBe(8);
    nm.reset();
    expect(await nm.allocate()).toBe(7);
  });

  it('clamps retention score steps within RETENTION_MAX_STEP_BPS (2000 bps)', () => {
    expect(clampRetentionStep(null, 12000)).toEqual({ scoreBps: 10000, clamped: true });
    expect(clampRetentionStep(5000, 9000)).toEqual({ scoreBps: 7000, clamped: true });
    expect(clampRetentionStep(5000, 1000)).toEqual({ scoreBps: 3000, clamped: true });
    expect(clampRetentionStep(5000, 6200)).toEqual({ scoreBps: 6200, clamped: false });
  });

  it('evaluates poke, buyback, expire, and graduation watch eligibility accurately', () => {
    const gradAt = 1_700_000_000;
    const afterGrace = gradAt + PARAMS.GRACE_DAYS * PARAMS.SECONDS_PER_DAY + 10;

    expect(
      isPokeEligible(
        {
          token: '0x1111111111111111111111111111111111111111',
          health: '0x2222222222222222222222222222222222222222',
          healthState: 'Healthy',
          graduatedAt: gradAt,
          lastPokeAt: 0,
        },
        afterGrace,
      ),
    ).toBe(true);

    expect(
      isBuybackEligible(
        {
          token: '0x1111111111111111111111111111111111111111',
          phase: 'graduated',
          healthState: 'Healthy',
          escrowWei: PARAMS.BUYBACK_MIN_ESCROW,
          lastBuybackAt: 0,
        },
        afterGrace,
      ),
    ).toBe(true);

    expect(
      isExpireEligible(
        {
          token: '0x1111111111111111111111111111111111111111',
          curve: '0x3333333333333333333333333333333333333333',
          phase: 'active',
          lastTradeAt: gradAt,
        },
        gradAt + PARAMS.EXPIRY_DAYS * PARAMS.SECONDS_PER_DAY,
      ),
    ).toBe(true);

    const near = findNearGraduation([
      {
        token: '0x1',
        symbol: 'HOT',
        phase: 'active',
        ethReserveWei: (PARAMS.GRAD_RAISE * 92n) / 100n,
      },
      {
        token: '0x2',
        symbol: 'NEW',
        phase: 'active',
        ethReserveWei: (PARAMS.GRAD_RAISE * 8n) / 100n,
      },
    ]);
    expect(near).toHaveLength(1);
    expect(near[0]?.symbol).toBe('HOT');
  });

  it('deduplicates notifications by event id', async () => {
    const dedupe = new EventDeduplicator();
    expect(dedupe.markIfNew('evt-1')).toBe(true);
    expect(dedupe.markIfNew('evt-1')).toBe(false);

    const send = vi.fn(async () => {});
    const worker = new NotifierWorker({ send });
    const subs = [
      { account: '0x1', channel: 'telegram' as const, target: '@u', categories: ['graduation'] },
    ];
    const event = {
      eventId: '0xhash-1',
      category: 'graduation' as const,
      token: '0x1',
      summary: '$TILE graduated',
    };
    expect(await worker.process(event, subs)).toBe(1);
    expect(await worker.process(event, subs)).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('loads poke, buyback, and retention candidates from DB + chain reader and dispatches Telegram/email', async () => {
    const token = '0x1111111111111111111111111111111111111111';
    const health = '0x2222222222222222222222222222222222222222';
    const source = new KeeperCandidateSource(
      {
        async query(sql) {
          if (sql.includes('FROM app.retention_computed')) {
            return {
              rows: [{ token, computed_bps: 7200, prev_bps: 6000, prev_epoch: 3 }],
            };
          }
          if (sql.includes('graduated_at')) {
            return {
              rows: [
                {
                  address: token,
                  health,
                  health_state: 'Healthy',
                  graduated_at: 1_700_000_000,
                },
              ],
            };
          }
          return {
            rows: [{ address: token, phase: 'graduated', health_state: 'Healthy' }],
          };
        },
      },
      {
        async readContract({ functionName }) {
          if (functionName === 'lastPokeAt') return 1_700_000_100n;
          if (functionName === 'buybackEscrow') return 20_000_000_000_000_000n;
          if (functionName === 'lastBuybackAt') return 0n;
          return 0n;
        },
      },
    );

    const pokeList = await source.fetchPokeCandidates();
    expect(pokeList).toHaveLength(1);
    expect(pokeList[0]?.lastPokeAt).toBe(1_700_000_100);

    const buybackList = await source.fetchBuybackCandidates(
      '0x3333333333333333333333333333333333333333',
      '0x4444444444444444444444444444444444444444',
    );
    expect(buybackList).toHaveLength(1);
    expect(buybackList[0]?.escrowWei).toBe(20_000_000_000_000_000n);

    const retList = await source.fetchRetentionCandidates();
    expect(retList).toEqual([
      {
        token,
        previousScoreBps: 6000,
        computedScoreBps: 7200,
        nextEpoch: 4,
      },
    ]);

    const calls: Array<{ url: string; body: string }> = [];
    const sender = new MultiChannelSender({
      telegramBotToken: 'bot-token',
      emailWebhookUrl: 'https://mail.example/send',
      fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(url), body: String(init?.body ?? '') });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }) as typeof fetch,
    });
    const notifier = new NotifierWorker(sender);
    const delivered = await notifier.process(
      { eventId: 'evt-99', category: 'graduation', token, summary: '$TILE graduated' },
      [
        { account: '0x1', channel: 'telegram', target: '12345', categories: ['graduation'] },
        { account: '0x2', channel: 'email', target: 'a@b.com', categories: ['graduation'] },
      ],
    );
    expect(delivered).toBe(2);
    expect(calls[0]?.url).toContain('api.telegram.org');
    expect(calls[1]?.url).toBe('https://mail.example/send');
  });
});
