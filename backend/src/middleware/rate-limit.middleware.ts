import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError';

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  /** Window length in milliseconds */
  windowMs: number;
  /** Maximum requests per key per window */
  max: number;
  /** Key prefix so separate limiters do not share counters */
  name: string;
  /** Optional hard bound for anonymous high-cardinality endpoints. */
  maxKeys?: number;
  /** Optional custom key (defaults to client IP) */
  keyGenerator?: (req: Request) => string;
}

/**
 * Simple in-memory fixed-window rate limiter.
 *
 * Suitable for a single-instance modular monolith. If the API is scaled horizontally,
 * replace the store with a shared one (e.g. Postgres or Redis) behind the same interface.
 */
export class RateLimiter {
  private buckets = new Map<string, Bucket>();

  constructor(private readonly options: RateLimitOptions) {}

  /** Returns remaining requests, or throws when the limit is exceeded. */
  hit(key: string, now: number = Date.now()): number {
    const fullKey = `${this.options.name}:${key}`;
    let bucket = this.buckets.get(fullKey);
    if (!bucket && this.options.maxKeys && this.buckets.size >= this.options.maxKeys) {
      for (const [entry, value] of this.buckets) {
        if (value.resetAt <= now) this.buckets.delete(entry);
      }
      if (this.buckets.size >= this.options.maxKeys)
        throw new AppError('Too many requests', 429, 'RATE_LIMIT_EXCEEDED');
    }
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + this.options.windowMs };
      this.buckets.set(fullKey, bucket);
    }
    bucket.count += 1;
    if (bucket.count > this.options.max) {
      const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
      throw new AppError('Too many requests. Please try again later.', 429, 'RATE_LIMIT_EXCEEDED', {
        retryAfterSeconds: retryAfter,
      });
    }
    this.prune(now);
    return this.options.max - bucket.count;
  }

  reset(): void {
    this.buckets.clear();
  }

  private prune(now: number): void {
    if (this.buckets.size < 10000) return;
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
    }
  }

  middleware() {
    return (req: Request, res: Response, next: NextFunction): void => {
      try {
        const key = this.options.keyGenerator
          ? this.options.keyGenerator(req)
          : req.ip || 'unknown';
        const remaining = this.hit(key);
        res.setHeader('X-RateLimit-Limit', String(this.options.max));
        res.setHeader('X-RateLimit-Remaining', String(Math.max(0, remaining)));
        next();
      } catch (error) {
        next(error);
      }
    };
  }
}

export const createRateLimiter = (options: RateLimitOptions): RateLimiter =>
  new RateLimiter(options);
