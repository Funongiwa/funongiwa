import { PARAMS } from '@funongiwa/config';

/**
 * Circuit breaker opening after `maxConsecutiveFailures` (default 5 per Section 9).
 */
export class CircuitBreaker {
  private failures = 0;
  private openUntilMs = 0;

  constructor(
    private readonly maxConsecutiveFailures = 5,
    private readonly cooldownMs = 5 * 60 * 1000,
  ) {}

  isOpen(nowMs = Date.now()): boolean {
    if (this.failures < this.maxConsecutiveFailures) return false;
    if (nowMs >= this.openUntilMs) {
      // Half-open retry allowed
      return false;
    }
    return true;
  }

  recordSuccess(): void {
    this.failures = 0;
    this.openUntilMs = 0;
  }

  recordFailure(nowMs = Date.now()): boolean {
    this.failures += 1;
    if (this.failures >= this.maxConsecutiveFailures) {
      this.openUntilMs = nowMs + this.cooldownMs;
      return true;
    }
    return false;
  }

  get failureCount(): number {
    return this.failures;
  }
}

/**
 * Enforces per-token concurrency of 1 (Section 9).
 */
export class PerTokenLock {
  private inFlight = new Set<string>();

  tryAcquire(token: string): boolean {
    const key = token.toLowerCase();
    if (this.inFlight.has(key)) return false;
    this.inFlight.add(key);
    return true;
  }

  release(token: string): void {
    this.inFlight.delete(token.toLowerCase());
  }

  async runExclusive<T>(token: string, fn: () => Promise<T>): Promise<T | null> {
    if (!this.tryAcquire(token)) return null;
    try {
      return await fn();
    } finally {
      this.release(token);
    }
  }
}

/**
 * Sequential nonce allocator that re-syncs from RPC after errors.
 */
export class NonceManager {
  private nextNonce: number | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly fetchNonce: () => Promise<number>) {}

  async allocate(): Promise<number> {
    let result = 0;
    this.queue = this.queue.then(async () => {
      if (this.nextNonce === null) {
        this.nextNonce = await this.fetchNonce();
      }
      result = this.nextNonce;
      this.nextNonce += 1;
    });
    await this.queue;
    return result;
  }

  reset(): void {
    this.nextNonce = null;
  }
}

/**
 * Clamps a candidate retention score to `[0, 10000]` and within `RETENTION_MAX_STEP_BPS`
 * of the previous published score (Section 5.8 & Section 9).
 */
export function clampRetentionStep(
  previousScoreBps: number | null,
  candidateScoreBps: number,
): { scoreBps: number; clamped: boolean } {
  const bounded = Math.min(PARAMS.BPS_DENOM, Math.max(0, Math.round(candidateScoreBps)));
  let clamped = bounded !== candidateScoreBps;

  if (previousScoreBps === null) {
    return { scoreBps: bounded, clamped };
  }

  const maxStep = PARAMS.RETENTION_MAX_STEP_BPS;
  const diff = bounded - previousScoreBps;
  if (Math.abs(diff) <= maxStep) {
    return { scoreBps: bounded, clamped };
  }

  clamped = true;
  const stepped =
    diff > 0
      ? Math.min(PARAMS.BPS_DENOM, previousScoreBps + maxStep)
      : Math.max(0, previousScoreBps - maxStep);
  return { scoreBps: stepped, clamped };
}

/**
 * Deduplicates notification delivery by unique on-chain event id.
 */
export class EventDeduplicator {
  private seen = new Set<string>();

  constructor(private readonly maxEntries = 50_000) {}

  markIfNew(eventId: string): boolean {
    if (this.seen.has(eventId)) return false;
    if (this.seen.size >= this.maxEntries) {
      const oldest = this.seen.values().next().value;
      if (oldest) this.seen.delete(oldest);
    }
    this.seen.add(eventId);
    return true;
  }
}
