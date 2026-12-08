/**
 * FunOnGiwa API & WebSocket Load Test (Spec M13 Hardening).
 *
 * Usage:
 *   API_URL=http://127.0.0.1:4000 pnpm --filter @funongiwa/api loadtest
 */
import WebSocket from 'ws';

const API_URL = (process.env['API_URL'] ?? 'http://127.0.0.1:4000').replace(/\/$/, '');
const WS_URL = (process.env['WS_URL'] ?? API_URL.replace(/^http/, 'ws') + '/ws').replace(
  /\/ws\/ws$/,
  '/ws',
);
const HTTP_REQUESTS = Number(process.env['LOAD_HTTP_REQUESTS'] ?? '600');
const HTTP_CONCURRENCY = Number(process.env['LOAD_HTTP_CONCURRENCY'] ?? '30');
const WS_CLIENTS = Number(process.env['LOAD_WS_CLIENTS'] ?? '100');
const P95_HTTP_LIMIT_MS = Number(process.env['LOAD_P95_HTTP_MS'] ?? '250');
const P95_WS_LIMIT_MS = Number(process.env['LOAD_P95_WS_MS'] ?? '500');

const GRADUATED_TOKEN = '0x1111111111111111111111111111111111111111';

const ROUTES = [
  '/healthz',
  '/v1/config',
  '/v1/tokens?sort=trending&limit=24',
  `/v1/tokens/${GRADUATED_TOKEN}`,
  `/v1/tokens/${GRADUATED_TOKEN}/candles?interval=15m`,
  '/v1/leaderboards/trust',
] as const;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx] ?? 0;
}

async function runHttpBenchmark() {
  const latencies: number[] = [];
  const statusCounts = new Map<number, number>();
  let transportErrors = 0;
  let nextIdx = 0;

  const startedAt = performance.now();

  async function worker(workerId: number) {
    while (true) {
      const i = nextIdx++;
      if (i >= HTTP_REQUESTS) break;
      const route = ROUTES[i % ROUTES.length]!;
      const simIp = `10.10.${Math.floor(i / 200)}.${(workerId * 7 + (i % 50)) % 250}`;
      const t0 = performance.now();
      try {
        const res = await fetch(`${API_URL}${route}`, {
          headers: { 'x-forwarded-for': simIp },
        });
        await res.arrayBuffer();
        const elapsed = performance.now() - t0;
        latencies.push(elapsed);
        statusCounts.set(res.status, (statusCounts.get(res.status) ?? 0) + 1);
      } catch {
        transportErrors += 1;
      }
    }
  }

  await Promise.all(Array.from({ length: HTTP_CONCURRENCY }, (_, id) => worker(id)));
  const durationMs = performance.now() - startedAt;

  latencies.sort((a, b) => a - b);
  const ok200 = statusCounts.get(200) ?? 0;
  const err5xx = [...statusCounts.entries()]
    .filter(([code]) => code >= 500)
    .reduce((acc, [, n]) => acc + n, 0);

  return {
    total: HTTP_REQUESTS,
    concurrency: HTTP_CONCURRENCY,
    ok200,
    err5xx,
    transportErrors,
    rps: Number(((HTTP_REQUESTS / durationMs) * 1000).toFixed(1)),
    p50Ms: Number(percentile(latencies, 50).toFixed(2)),
    p95Ms: Number(percentile(latencies, 95).toFixed(2)),
    p99Ms: Number(percentile(latencies, 99).toFixed(2)),
    maxMs: Number((latencies[latencies.length - 1] ?? 0).toFixed(2)),
    statuses: Object.fromEntries(statusCounts.entries()),
  };
}

async function runRateLimitCheck() {
  const burstIp = `198.51.100.${Math.floor(Math.random() * 200) + 10}`;
  let okCount = 0;
  let rateLimitedCount = 0;
  // Read bucket allows 120 req/60s per IP; fire 135 sequentially/batched from one IP
  const batchSize = 15;
  for (let b = 0; b < 9; b++) {
    const results = await Promise.all(
      Array.from({ length: batchSize }, () =>
        fetch(`${API_URL}/v1/tokens?limit=1`, { headers: { 'x-forwarded-for': burstIp } }).then(
          async (r) => {
            await r.arrayBuffer();
            return r.status;
          },
        ),
      ),
    );
    for (const status of results) {
      if (status === 200) okCount += 1;
      if (status === 429) rateLimitedCount += 1;
    }
  }
  return { burstRequests: 135, okCount, rateLimitedCount };
}

async function runWebSocketBenchmark() {
  const ackLatencies: number[] = [];
  let connected = 0;
  let acked = 0;
  let errors = 0;

  const startedAt = performance.now();

  const tasks = Array.from({ length: WS_CLIENTS }, (_, i) => {
    return new Promise<void>((resolve) => {
      const t0 = performance.now();
      const ws = new WebSocket(WS_URL);
      const timer = setTimeout(() => {
        errors += 1;
        ws.terminate();
        resolve();
      }, 10_000);

      ws.on('open', () => {
        connected += 1;
        ws.send(
          JSON.stringify({
            type: 'subscribe',
            channels: ['feed:new', 'feed:graduated', `trades:${GRADUATED_TOKEN}`],
          }),
        );
      });

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as { type?: string; channels?: string[] };
          if (
            msg.type === 'subscribed' &&
            Array.isArray(msg.channels) &&
            msg.channels.length === 3
          ) {
            acked += 1;
            ackLatencies.push(performance.now() - t0);
            clearTimeout(timer);
            ws.send(JSON.stringify({ type: 'unsubscribe', channels: ['feed:new'] }));
            // Brief stagger before closing so all sockets coexist concurrently
            setTimeout(() => {
              ws.close(1000, `client-${i}`);
              resolve();
            }, 150);
          }
        } catch {
          errors += 1;
        }
      });

      ws.on('error', () => {
        errors += 1;
        clearTimeout(timer);
        resolve();
      });
    });
  });

  await Promise.all(tasks);
  const durationMs = performance.now() - startedAt;
  ackLatencies.sort((a, b) => a - b);

  return {
    clients: WS_CLIENTS,
    connected,
    acked,
    errors,
    durationMs: Number(durationMs.toFixed(1)),
    p50AckMs: Number(percentile(ackLatencies, 50).toFixed(2)),
    p95AckMs: Number(percentile(ackLatencies, 95).toFixed(2)),
    maxAckMs: Number((ackLatencies[ackLatencies.length - 1] ?? 0).toFixed(2)),
  };
}

async function main() {
  console.log(`Running FunOnGiwa API & WS load test against ${API_URL} (${WS_URL})...`);

  const http = await runHttpBenchmark();
  const rateLimit = await runRateLimitCheck();
  const ws = await runWebSocketBenchmark();

  const report = {
    timestamp: new Date().toISOString(),
    target: { api: API_URL, ws: WS_URL },
    http,
    rateLimit,
    ws,
  };

  console.log(JSON.stringify(report, null, 2));

  const failures: string[] = [];
  if (http.transportErrors > 0) failures.push(`HTTP transportErrors=${http.transportErrors}`);
  if (http.err5xx > 0) failures.push(`HTTP 5xx=${http.err5xx}`);
  if (http.ok200 !== http.total) failures.push(`HTTP 200=${http.ok200}/${http.total}`);
  if (http.p95Ms > P95_HTTP_LIMIT_MS) {
    failures.push(`HTTP p95=${http.p95Ms}ms > ${P95_HTTP_LIMIT_MS}ms`);
  }
  if (rateLimit.rateLimitedCount === 0) {
    failures.push('Rate limit check did not observe HTTP 429 under single-IP burst');
  }
  if (ws.errors > 0 || ws.acked !== WS_CLIENTS) {
    failures.push(`WS acked=${ws.acked}/${WS_CLIENTS}, errors=${ws.errors}`);
  }
  if (ws.p95AckMs > P95_WS_LIMIT_MS) {
    failures.push(`WS p95Ack=${ws.p95AckMs}ms > ${P95_WS_LIMIT_MS}ms`);
  }

  if (failures.length > 0) {
    console.error('LOAD TEST FAILED:', failures.join('; '));
    process.exit(1);
  }
  console.log('LOAD TEST PASSED: all HTTP, rate-limit, and WebSocket SLO gates met.');
}

void main();
