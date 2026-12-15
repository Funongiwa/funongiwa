import { z } from 'zod';
import type { EthUsdPrice } from '@funongiwa/sdk/types';
import type { CacheClient } from './cache.js';

export interface EthPriceProvider {
  getEthUsdPrice(): Promise<EthUsdPrice>;
}

const PositiveNumberSchema = z.coerce.number().finite().positive();

const CoinbaseSchema = z.object({
  data: z.object({
    amount: PositiveNumberSchema,
  }),
});

const CoinGeckoSchema = z.object({
  ethereum: z.object({
    usd: PositiveNumberSchema,
  }),
});

const KrakenSchema = z.object({
  result: z.record(
    z.string(),
    z.object({
      c: z.tuple([PositiveNumberSchema, z.string()]),
    }),
  ),
});

interface SourceDef {
  name: string;
  url: string;
  parse: (json: unknown) => number | null;
}

const SOURCES: readonly SourceDef[] = [
  {
    name: 'coinbase',
    url: 'https://api.coinbase.com/v2/prices/ETH-USD/spot',
    parse: (json) => {
      const parsed = CoinbaseSchema.safeParse(json);
      return parsed.success ? parsed.data.data.amount : null;
    },
  },
  {
    name: 'coingecko',
    url: 'https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd',
    parse: (json) => {
      const parsed = CoinGeckoSchema.safeParse(json);
      return parsed.success ? parsed.data.ethereum.usd : null;
    },
  },
  {
    name: 'kraken',
    url: 'https://api.kraken.com/0/public/Ticker?pair=ETHUSD',
    parse: (json) => {
      const parsed = KrakenSchema.safeParse(json);
      if (!parsed.success) return null;
      const first = Object.values(parsed.data.result)[0];
      return first ? first.c[0] : null;
    },
  },
];

const CACHE_KEY = 'price:eth_usd';
const CACHE_TTL_SEC = 60;

export class LiveEthPriceProvider implements EthPriceProvider {
  private lastKnown: EthUsdPrice | null = null;
  private inflight: Promise<EthUsdPrice> | null = null;

  constructor(
    private readonly cache: CacheClient,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly overrideUsd?: number,
  ) {}

  async getEthUsdPrice(): Promise<EthUsdPrice> {
    if (this.overrideUsd && Number.isFinite(this.overrideUsd) && this.overrideUsd > 0) {
      return {
        ethUsd: this.overrideUsd,
        updatedAt: Math.floor(Date.now() / 1000),
        source: 'override',
      };
    }

    const cachedRaw = await this.cache.get(CACHE_KEY);
    if (cachedRaw) {
      try {
        const parsed = JSON.parse(cachedRaw) as EthUsdPrice;
        if (typeof parsed.ethUsd === 'number' && parsed.ethUsd > 0) {
          this.lastKnown = parsed;
          return parsed;
        }
      } catch {
        // ignore corrupted cache entry
      }
    }

    if (this.inflight) return this.inflight;

    this.inflight = this.fetchFresh().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async fetchFresh(): Promise<EthUsdPrice> {
    for (const src of SOURCES) {
      try {
        const res = await this.fetchFn(src.url, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(4000),
        });
        if (!res.ok) continue;
        const json: unknown = await res.json();
        const price = src.parse(json);
        if (price !== null) {
          const entry: EthUsdPrice = {
            ethUsd: Math.round(price * 100) / 100,
            updatedAt: Math.floor(Date.now() / 1000),
            source: src.name,
          };
          this.lastKnown = entry;
          await this.cache.set(CACHE_KEY, JSON.stringify(entry), CACHE_TTL_SEC);
          return entry;
        }
      } catch {
        // try next source
      }
    }

    if (this.lastKnown) {
      return { ...this.lastKnown, source: `${this.lastKnown.source}:stale` };
    }

    return {
      ethUsd: null,
      updatedAt: Math.floor(Date.now() / 1000),
      source: 'unavailable',
    };
  }
}
