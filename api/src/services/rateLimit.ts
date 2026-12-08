import type { MiddlewareHandler } from 'hono';
import type { CacheClient } from './cache.js';

export function rateLimitMiddleware(
  cache: CacheClient,
  bucket: string,
  maxRequests: number,
  windowSeconds: number,
): MiddlewareHandler {
  return async (c, next) => {
    const forwarded = c.req.header('x-forwarded-for');
    const ip = forwarded ? forwarded.split(',')[0]?.trim() || 'unknown' : 'local';
    const key = `rl:${bucket}:${ip}`;
    const count = await cache.incrWindow(key, windowSeconds);
    c.header('X-RateLimit-Limit', String(maxRequests));
    c.header('X-RateLimit-Remaining', String(Math.max(0, maxRequests - count)));

    if (count > maxRequests) {
      return c.json(
        {
          error: {
            code: 'RATE_LIMITED',
            message: 'Too many requests. Please slow down and try again shortly.',
          },
        },
        429,
      );
    }
    await next();
  };
}
