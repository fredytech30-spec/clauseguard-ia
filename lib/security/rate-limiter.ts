/**
 * In-memory sliding-window log rate limiter with bounded LRU bucket storage.
 * Pure TypeScript with zero framework dependencies for deterministic Node testing.
 */

export interface SlidingWindowRateLimiterOptions {
  /** Sliding window duration in milliseconds (> 0). */
  windowMs: number;
  /** Maximum requests allowed within a single sliding window per bucket key (>= 1). */
  maxRequests: number;
  /** Maximum distinct client buckets retained in memory before LRU eviction. */
  maxKeys?: number;
  /** Injectable clock (ms since epoch) for deterministic testing. */
  now?: () => number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  resetAtEpochSeconds: number;
  retryAfterMs: number;
  retryAfterSeconds: number;
}

export const ANALYZE_RATE_LIMIT_CONFIG = Object.freeze({
  windowMs: 60_000,
  maxRequests: 15,
});

export const NEGOTIATE_RATE_LIMIT_CONFIG = Object.freeze({
  windowMs: 60_000,
  maxRequests: 30,
});

const DEFAULT_MAX_KEYS = 5_000;
const MAX_CLIENT_KEY_LENGTH = 128;

const CLIENT_IP_HEADERS = [
  'cf-connecting-ip',
  'x-real-ip',
  'x-forwarded-for',
  'x-vercel-forwarded-for',
  'x-client-ip',
] as const;

function assertPositiveInt(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 1) {
    throw new RangeError(`${label} must be a positive finite number.`);
  }
  return Math.trunc(value);
}

/**
 * Normalizes and bounds a rate-limit bucket key, stripping control characters.
 */
export function sanitizeClientKey(raw: string | null | undefined): string {
  if (!raw) return 'anonymous';
  const cleaned = raw
    .trim()
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[^a-zA-Z0-9.:_-]/g, '')
    .slice(0, MAX_CLIENT_KEY_LENGTH);
  return cleaned.length > 0 ? cleaned : 'anonymous';
}

function unwrapIpToken(raw: string): string {
  let token = raw.split(',')[0]?.trim() ?? '';
  if (!token) return '';

  // Unwrap bracketed IPv6 like "[2001:db8::1]:443"
  if (token.startsWith('[')) {
    const closeIdx = token.indexOf(']');
    if (closeIdx > 1) {
      token = token.slice(1, closeIdx);
    }
  } else if (token.includes('.') && token.includes(':')) {
    // Strip IPv4 ":port" suffix like "203.0.113.5:51423"
    token = token.split(':')[0] ?? token;
  }

  return token.toLowerCase();
}

/**
 * Extracts a sanitized client identifier from standard proxy/edge headers.
 */
export function extractClientIdentifier(request: { headers: Headers }): string {
  for (const headerName of CLIENT_IP_HEADERS) {
    const raw = request.headers.get(headerName);
    if (!raw) continue;
    const unwrapped = unwrapIpToken(raw);
    const sanitized = sanitizeClientKey(unwrapped);
    if (sanitized !== 'anonymous') {
      return sanitized;
    }
  }

  return 'anonymous';
}

/**
 * Builds an isolated per-route rate-limit bucket key (`<scope>:<clientId>`).
 */
export function buildRateLimitKey(scope: string, request: { headers: Headers }): string {
  return `${scope}:${extractClientIdentifier(request)}`;
}

/**
 * Builds standard rate-limit response headers (plus `Retry-After` when throttled).
 */
export function buildRateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(result.resetAtEpochSeconds),
  };

  if (!result.allowed) {
    headers['Retry-After'] = String(Math.max(1, result.retryAfterSeconds));
  }

  return headers;
}

export class SlidingWindowRateLimiter {
  readonly windowMs: number;
  readonly maxRequests: number;
  readonly maxKeys: number;
  private readonly now: () => number;
  private readonly buckets = new Map<string, number[]>();

  constructor(options: SlidingWindowRateLimiterOptions) {
    this.windowMs = assertPositiveInt(options.windowMs, 'windowMs');
    this.maxRequests = assertPositiveInt(options.maxRequests, 'maxRequests');
    this.maxKeys = assertPositiveInt(options.maxKeys ?? DEFAULT_MAX_KEYS, 'maxKeys');
    this.now = options.now ?? (() => Date.now());
  }

  private getActiveTimestamps(key: string, currentNow: number): number[] {
    const existing = this.buckets.get(key);
    if (!existing || existing.length === 0) return [];

    const cutoffMs = currentNow - this.windowMs;
    let firstActiveIndex = 0;
    while (firstActiveIndex < existing.length && existing[firstActiveIndex] <= cutoffMs) {
      firstActiveIndex += 1;
    }

    if (firstActiveIndex === existing.length) {
      this.buckets.delete(key);
      return [];
    }

    if (firstActiveIndex > 0) {
      const trimmed = existing.slice(firstActiveIndex);
      this.buckets.set(key, trimmed);
      return trimmed;
    }

    return existing;
  }

  private touchBucket(bucketKey: string, timestamps: number[]): void {
    this.buckets.delete(bucketKey);
    this.buckets.set(bucketKey, timestamps);
  }

  private evictIfNeeded(currentNow: number): void {
    if (this.buckets.size <= this.maxKeys) return;

    this.pruneExpired(currentNow);
    while (this.buckets.size > this.maxKeys) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey === undefined) break;
      this.buckets.delete(oldestKey);
    }
  }

  /**
   * Records a request attempt if within quota and returns sliding-window metadata.
   * Rejected attempts do not consume quota so repeated retries do not extend lockouts.
   */
  consume(rawKey: string, nowMs = this.now()): RateLimitResult {
    const key = sanitizeClientKey(rawKey);
    const active = this.getActiveTimestamps(key, nowMs);

    if (active.length >= this.maxRequests) {
      const oldestActive = active[0];
      const resetAtMs = oldestActive + this.windowMs;
      const retryAfterMs = Math.max(1, resetAtMs - nowMs);
      this.touchBucket(key, active);

      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        resetAtMs,
        resetAtEpochSeconds: Math.ceil(resetAtMs / 1000),
        retryAfterMs,
        retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
      };
    }

    active.push(nowMs);
    this.touchBucket(key, active);
    this.evictIfNeeded(nowMs);

    const oldestActive = active[0];
    const resetAtMs = oldestActive + this.windowMs;

    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - active.length),
      resetAtMs,
      resetAtEpochSeconds: Math.ceil(resetAtMs / 1000),
      retryAfterMs: 0,
      retryAfterSeconds: 0,
    };
  }

  /**
   * Inspects the quota state for `rawKey` without mutating stored timestamps.
   */
  peek(rawKey: string, nowMs = this.now()): RateLimitResult {
    const key = sanitizeClientKey(rawKey);
    const active = this.getActiveTimestamps(key, nowMs);

    if (active.length === 0) {
      const resetAtMs = nowMs + this.windowMs;
      return {
        allowed: true,
        limit: this.maxRequests,
        remaining: this.maxRequests,
        resetAtMs,
        resetAtEpochSeconds: Math.ceil(resetAtMs / 1000),
        retryAfterMs: 0,
        retryAfterSeconds: 0,
      };
    }

    const oldestActive = active[0];
    const resetAtMs = oldestActive + this.windowMs;

    if (active.length >= this.maxRequests) {
      const retryAfterMs = Math.max(1, resetAtMs - nowMs);
      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        resetAtMs,
        resetAtEpochSeconds: Math.ceil(resetAtMs / 1000),
        retryAfterMs,
        retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
      };
    }

    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - active.length),
      resetAtMs,
      resetAtEpochSeconds: Math.ceil(resetAtMs / 1000),
      retryAfterMs: 0,
      retryAfterSeconds: 0,
    };
  }

  /**
   * Removes expired client buckets and returns how many buckets were evicted.
   */
  pruneExpired(nowMs = this.now()): number {
    const cutoffMs = nowMs - this.windowMs;
    let removed = 0;

    for (const [bucketKey, timestamps] of this.buckets.entries()) {
      const firstActiveIndex = timestamps.findIndex((ts) => ts > cutoffMs);
      if (firstActiveIndex === -1) {
        this.buckets.delete(bucketKey);
        removed += 1;
      } else if (firstActiveIndex > 0) {
        timestamps.splice(0, firstActiveIndex);
      }
    }

    return removed;
  }

  /**
   * Number of tracked client buckets currently in memory.
   */
  size(): number {
    return this.buckets.size;
  }

  /**
   * Clears one key or all tracked buckets.
   */
  reset(rawKey?: string): void {
    if (rawKey === undefined) {
      this.buckets.clear();
      return;
    }
    this.buckets.delete(sanitizeClientKey(rawKey));
  }
}

export function createSlidingWindowRateLimiter(
  options: SlidingWindowRateLimiterOptions
): SlidingWindowRateLimiter {
  return new SlidingWindowRateLimiter(options);
}

const GLOBAL_LIMITERS_SYMBOL = Symbol.for('clauseguard.rateLimiters.v1');

interface GlobalLimiterRegistry {
  analyze: SlidingWindowRateLimiter;
  negotiate: SlidingWindowRateLimiter;
}

function getLimiterRegistry(): GlobalLimiterRegistry {
  const g = globalThis as typeof globalThis & {
    [GLOBAL_LIMITERS_SYMBOL]?: GlobalLimiterRegistry;
  };

  if (!g[GLOBAL_LIMITERS_SYMBOL]) {
    g[GLOBAL_LIMITERS_SYMBOL] = {
      analyze: new SlidingWindowRateLimiter(ANALYZE_RATE_LIMIT_CONFIG),
      negotiate: new SlidingWindowRateLimiter(NEGOTIATE_RATE_LIMIT_CONFIG),
    };
  }

  return g[GLOBAL_LIMITERS_SYMBOL];
}

export const analyzeRateLimiter = getLimiterRegistry().analyze;
export const negotiateRateLimiter = getLimiterRegistry().negotiate;

export function resetAllRateLimiters(): void {
  analyzeRateLimiter.reset();
  negotiateRateLimiter.reset();
}
