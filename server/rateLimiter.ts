import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

interface BucketEntry {
  timestamps: number[];
  lastSeenAt: number;
}

const PROCESS_SALT = crypto.randomBytes(16).toString('hex');

export function hashRateLimitKey(raw: string): string {
  return crypto.createHash('sha256').update(`${PROCESS_SALT}:${raw}`).digest('hex').slice(0, 24);
}

export function extractClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export class SlidingWindowLimiter {
  private readonly buckets = new Map<string, BucketEntry>();
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private lastCleanupAt = Date.now();

  constructor(maxAttempts: number, windowMs: number) {
    this.maxAttempts = maxAttempts;
    this.windowMs = windowMs;
  }

  consume(key: string): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
    const now = Date.now();
    this.maybeCleanup(now);

    const hashedKey = hashRateLimitKey(key);
    const cutoff = now - this.windowMs;
    const existing = this.buckets.get(hashedKey);
    const activeTimestamps = existing ? existing.timestamps.filter((t) => t > cutoff) : [];

    if (activeTimestamps.length >= this.maxAttempts) {
      const oldest = activeTimestamps[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.buckets.set(hashedKey, { timestamps: activeTimestamps, lastSeenAt: now });
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    activeTimestamps.push(now);
    this.buckets.set(hashedKey, { timestamps: activeTimestamps, lastSeenAt: now });

    return {
      allowed: true,
      remaining: Math.max(0, this.maxAttempts - activeTimestamps.length),
      retryAfterSeconds: 0,
    };
  }

  private maybeCleanup(now: number): void {
    if (now - this.lastCleanupAt < 60_000 && this.buckets.size < 2000) return;
    this.lastCleanupAt = now;
    const cutoff = now - this.windowMs;
    for (const [key, entry] of this.buckets.entries()) {
      if (entry.lastSeenAt < cutoff) {
        this.buckets.delete(key);
      }
    }
  }
}

export function createApiRateLimitMiddleware(maxAttempts: number, windowMs: number) {
  const limiter = new SlidingWindowLimiter(maxAttempts, windowMs);
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = extractClientIp(req);
    const result = limiter.consume(`api:${ip}`);
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
      res.status(429).json({
        error: 'Demasiadas solicitudes. Intenta nuevamente en unos segundos.',
        retryAfterSeconds: result.retryAfterSeconds,
      });
      return;
    }
    next();
  };
}
