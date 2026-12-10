export interface RateLimitOptions {
  max: number;
  windowMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export class InMemoryRateLimiter {
  private readonly entries = new Map<string, RateLimitEntry>();

  constructor(private readonly options: RateLimitOptions) {
    if (
      !Number.isInteger(options.max) ||
      options.max < 1 ||
      !Number.isInteger(options.windowMs) ||
      options.windowMs < 1
    ) {
      throw new Error("Opciones de rate limit invalidas");
    }
  }

  consume(key: string, now = Date.now()): RateLimitDecision {
    this.prune(now);

    const entry = this.entries.get(key);
    if (!entry || now >= entry.resetAt) {
      const resetAt = now + this.options.windowMs;
      this.entries.set(key, { count: 1, resetAt });
      return {
        allowed: true,
        retryAfterSeconds: this.secondsUntil(resetAt, now),
        remaining: this.options.max - 1,
      };
    }

    if (entry.count >= this.options.max) {
      return {
        allowed: false,
        retryAfterSeconds: this.secondsUntil(entry.resetAt, now),
        remaining: 0,
      };
    }

    entry.count += 1;
    return {
      allowed: true,
      retryAfterSeconds: this.secondsUntil(entry.resetAt, now),
      remaining: this.options.max - entry.count,
    };
  }

  reset(key: string): void {
    this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }

  private prune(now: number): void {
    if (this.entries.size < 1000) {
      return;
    }

    for (const [key, entry] of this.entries) {
      if (now >= entry.resetAt) {
        this.entries.delete(key);
      }
    }
  }

  private secondsUntil(resetAt: number, now: number): number {
    return Math.max(1, Math.ceil((resetAt - now) / 1000));
  }
}
