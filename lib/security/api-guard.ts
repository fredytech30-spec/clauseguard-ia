/**
 * Shared HTTP security guard and route handlers for ClauseGuard JSON API routes.
 * Enforces sliding-window rate limiting (429 + Retry-After), strict JSON Content-Type (415),
 * bounded UTF-8 streaming payload size (413), prototype-pollution/depth checks (400),
 * domain schema validation, and non-leaking error sanitization.
 */

import type {
  AnalyzeContractInput,
  AuditReport,
  NegotiationEmail,
  NegotiationRequestInput,
} from '../domain/types';
import { analyzeContract } from '../services/audit-orchestrator';
import { generateNegotiationEmail } from '../services/negotiation-service';
import {
  validateAnalyzeRequest,
  validateNegotiateRequest,
  type ValidationResult,
} from '../validation/schemas';
import {
  analyzeRateLimiter,
  buildRateLimitHeaders,
  buildRateLimitKey,
  negotiateRateLimiter,
  type SlidingWindowRateLimiter,
} from './rate-limiter';

export const MAX_ANALYZE_BODY_BYTES = 1_048_576; // 1 MiB (supports up to 250k multi-byte UTF-8 chars)
export const MAX_NEGOTIATE_BODY_BYTES = 1_048_576; // 1 MiB (AuditReport payload)
export const MAX_JSON_NESTING_DEPTH = 32;
const MAX_ERROR_MESSAGE_LENGTH = 240;

const DANGEROUS_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const JSON_CONTENT_TYPE_RE = /^application\/(?:[a-z0-9.+-]+\+)?json(?:\s*;.*)?$/i;
const SENSITIVE_ERROR_PATTERNS = [
  /gsk_[A-Za-z0-9_-]{8,}/i,
  /Bearer\s+[A-Za-z0-9._-]+/i,
  /api[_-]?key\s*[:=]\s*\S+/i,
];

export const BASE_API_SECURITY_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  Pragma: 'no-cache',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
});

export type ApiErrorCode =
  | 'RATE_LIMIT_EXCEEDED'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'PAYLOAD_TOO_LARGE'
  | 'INVALID_JSON'
  | 'VALIDATION_ERROR'
  | 'TIMEOUT'
  | 'INTERNAL_ERROR';

export interface GuardJsonPostOptions<T> {
  request: Request;
  scope: 'analyze' | 'negotiate';
  limiter: SlidingWindowRateLimiter;
  validate: (input: unknown) => ValidationResult<T>;
  maxBodyBytes?: number;
}

export type GuardJsonPostResult<T> =
  | {
      ok: true;
      data: T;
      headers: Record<string, string>;
      clientKey: string;
    }
  | {
      ok: false;
      status: 400 | 413 | 415 | 429;
      error: string;
      code: ApiErrorCode;
      retryAfterSeconds?: number;
      headers: Record<string, string>;
    };

export type BoundedBodyReadResult =
  | { ok: true; data: unknown }
  | { ok: false; status: 400 | 413; code: 'INVALID_JSON' | 'PAYLOAD_TOO_LARGE'; error: string };

export function isJsonContentType(contentType: string | null): boolean {
  if (!contentType) return false;
  return JSON_CONTENT_TYPE_RE.test(contentType.trim());
}

export function buildApiSecurityHeaders(
  rateLimitHeaders: Record<string, string>,
  extraHeaders?: Record<string, string>
): Record<string, string> {
  return {
    ...BASE_API_SECURITY_HEADERS,
    ...rateLimitHeaders,
    ...(extraHeaders ?? {}),
  };
}

export function createJsonApiResponse(
  body: unknown,
  status: number,
  headers: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...headers,
    },
  });
}

function inspectJsonSafety(value: unknown): string | null {
  const stack: Array<{ node: unknown; depth: number }> = [{ node: value, depth: 0 }];

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;

    if (current.depth > MAX_JSON_NESTING_DEPTH) {
      return `JSON payload exceeds maximum nesting depth (${MAX_JSON_NESTING_DEPTH}).`;
    }

    const { node, depth } = current;
    if (node === null || typeof node !== 'object') {
      continue;
    }

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        stack.push({ node: node[i], depth: depth + 1 });
      }
      continue;
    }

    const record = node as Record<string, unknown>;
    const ownKeys = Object.getOwnPropertyNames(record);
    for (const key of ownKeys) {
      if (DANGEROUS_OBJECT_KEYS.has(key)) {
        return `Disallowed JSON property key: ${key}.`;
      }
      stack.push({ node: record[key], depth: depth + 1 });
    }
  }

  return null;
}

async function readStreamWithinLimit(
  request: Request,
  maxBodyBytes: number
): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  if (!request.body) {
    const text = await request.text();
    const byteLength = new TextEncoder().encode(text).byteLength;
    if (byteLength > maxBodyBytes) {
      return {
        ok: false,
        error: `Request payload exceeds maximum size (${maxBodyBytes} bytes).`,
      };
    }
    return { ok: true, text };
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const chunks: string[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBodyBytes) {
        await reader.cancel().catch(() => {});
        return {
          ok: false,
          error: `Request payload exceeds maximum size (${maxBodyBytes} bytes).`,
        };
      }

      chunks.push(decoder.decode(value, { stream: true }));
    }

    chunks.push(decoder.decode());
    return { ok: true, text: chunks.join('') };
  } finally {
    reader.releaseLock();
  }
}

/**
 * Reads and parses a JSON request body while strictly enforcing `maxBodyBytes`
 * and rejecting empty, malformed, deeply nested, or prototype-polluting payloads.
 */
export async function readBoundedJsonBody(
  request: Request,
  maxBodyBytes: number
): Promise<BoundedBodyReadResult> {
  const declaredLengthHeader = request.headers.get('content-length');
  if (declaredLengthHeader !== null) {
    const declaredLength = Number.parseInt(declaredLengthHeader, 10);
    if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) {
      return {
        ok: false,
        status: 413,
        code: 'PAYLOAD_TOO_LARGE',
        error: `Request payload exceeds maximum size (${maxBodyBytes} bytes).`,
      };
    }
  }

  let rawText: string;
  try {
    const readResult = await readStreamWithinLimit(request, maxBodyBytes);
    if (!readResult.ok) {
      return {
        ok: false,
        status: 413,
        code: 'PAYLOAD_TOO_LARGE',
        error: readResult.error,
      };
    }
    rawText = readResult.text;
  } catch {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_JSON',
      error: 'Unable to read request body.',
    };
  }

  if (rawText.trim().length === 0) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_JSON',
      error: 'Request body must not be empty.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText) as unknown;
  } catch {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_JSON',
      error: 'Invalid JSON request body.',
    };
  }

  const safetyError = inspectJsonSafety(parsed);
  if (safetyError) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_JSON',
      error: safetyError,
    };
  }

  return { ok: true, data: parsed };
}

/**
 * Sanitizes thrown runtime errors for safe client responses (redacting tokens/secrets,
 * mapping AbortError to 504, collapsing control chars, and bounding length).
 */
export function sanitizeApiError(
  error: unknown,
  fallback: string
): { status: 500 | 504; code: 'INTERNAL_ERROR' | 'TIMEOUT'; message: string } {
  if (error instanceof Error && error.name === 'AbortError') {
    return {
      status: 504,
      code: 'TIMEOUT',
      message: 'Audit processing timed out or was aborted.',
    };
  }

  if (!(error instanceof Error)) {
    return { status: 500, code: 'INTERNAL_ERROR', message: fallback };
  }

  const raw = error.message;
  if (SENSITIVE_ERROR_PATTERNS.some((pattern) => pattern.test(raw))) {
    return { status: 500, code: 'INTERNAL_ERROR', message: fallback };
  }

  const collapsed = raw.replace(/[\r\n\t]+/g, ' ').trim();
  if (!collapsed) {
    return { status: 500, code: 'INTERNAL_ERROR', message: fallback };
  }

  return {
    status: 500,
    code: 'INTERNAL_ERROR',
    message: collapsed.slice(0, MAX_ERROR_MESSAGE_LENGTH),
  };
}

/**
 * Runs the full inbound security pipeline for JSON POST routes:
 * 1) Sliding-window rate limit (`429` + `Retry-After`)
 * 2) Strict `application/json` Content-Type (`415`)
 * 3) Bounded UTF-8 body read + JSON safety check (`413` / `400`)
 * 4) Strict domain schema validation (`400` / `413`)
 */
export async function guardJsonPostRequest<T>(
  options: GuardJsonPostOptions<T>
): Promise<GuardJsonPostResult<T>> {
  const { request, scope, limiter, validate } = options;
  const maxBodyBytes =
    options.maxBodyBytes ??
    (scope === 'analyze' ? MAX_ANALYZE_BODY_BYTES : MAX_NEGOTIATE_BODY_BYTES);

  const clientKey = buildRateLimitKey(scope, request);
  const rateResult = limiter.consume(clientKey);
  const headers = buildApiSecurityHeaders(buildRateLimitHeaders(rateResult));

  if (!rateResult.allowed) {
    return {
      ok: false,
      status: 429,
      code: 'RATE_LIMIT_EXCEEDED',
      error: 'Too many requests. Please wait before retrying.',
      retryAfterSeconds: rateResult.retryAfterSeconds,
      headers,
    };
  }

  if (!isJsonContentType(request.headers.get('content-type'))) {
    return {
      ok: false,
      status: 415,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      error: 'Content-Type must be application/json.',
      headers,
    };
  }

  const bodyResult = await readBoundedJsonBody(request, maxBodyBytes);
  if (!bodyResult.ok) {
    return {
      ok: false,
      status: bodyResult.status,
      code: bodyResult.code,
      error: bodyResult.error,
      headers,
    };
  }

  const validation = validate(bodyResult.data);
  if (!validation.ok) {
    return {
      ok: false,
      status: validation.status,
      code: validation.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'VALIDATION_ERROR',
      error: validation.error,
      headers,
    };
  }

  return {
    ok: true,
    data: validation.data,
    headers,
    clientKey,
  };
}

async function handleProtectedJsonPost<TInput, TOutput>(options: {
  request: Request;
  scope: 'analyze' | 'negotiate';
  limiter: SlidingWindowRateLimiter;
  validate: (input: unknown) => ValidationResult<TInput>;
  maxBodyBytes: number;
  execute: (data: TInput, request: Request) => Promise<TOutput> | TOutput;
  successHeaders?: (data: TInput) => Record<string, string>;
  errorFallback: string;
}): Promise<Response> {
  const guard = await guardJsonPostRequest({
    request: options.request,
    scope: options.scope,
    limiter: options.limiter,
    validate: options.validate,
    maxBodyBytes: options.maxBodyBytes,
  });

  if (!guard.ok) {
    return createJsonApiResponse(
      {
        error: guard.error,
        code: guard.code,
        ...(guard.retryAfterSeconds !== undefined
          ? { retryAfterSeconds: guard.retryAfterSeconds }
          : {}),
      },
      guard.status,
      guard.headers
    );
  }

  try {
    const result = await options.execute(guard.data, options.request);
    return createJsonApiResponse(result, 200, {
      ...guard.headers,
      ...(options.successHeaders ? options.successHeaders(guard.data) : {}),
    });
  } catch (error: unknown) {
    const sanitized = sanitizeApiError(error, options.errorFallback);
    return createJsonApiResponse(
      { error: sanitized.message, code: sanitized.code },
      sanitized.status,
      guard.headers
    );
  }
}

export interface AnalyzePostDeps {
  rateLimiter?: SlidingWindowRateLimiter;
  analyze?: (input: AnalyzeContractInput, options?: { signal?: AbortSignal }) => Promise<AuditReport>;
}

export async function handleAnalyzePost(
  request: Request,
  deps: AnalyzePostDeps = {}
): Promise<Response> {
  return handleProtectedJsonPost<AnalyzeContractInput, AuditReport>({
    request,
    scope: 'analyze',
    limiter: deps.rateLimiter ?? analyzeRateLimiter,
    validate: validateAnalyzeRequest,
    maxBodyBytes: MAX_ANALYZE_BODY_BYTES,
    // Zero-retention enforcement: processed strictly in volatile memory, never written to disk or DB.
    execute: (data, req) => (deps.analyze ?? analyzeContract)(data, { signal: req.signal }),
    successHeaders: (data) => ({
      'X-Zero-Retention': data.zeroRetention ? 'enforced' : 'standard',
    }),
    errorFallback: 'Unable to analyze contract.',
  });
}

export interface NegotiatePostDeps {
  rateLimiter?: SlidingWindowRateLimiter;
  negotiate?: (input: NegotiationRequestInput) => NegotiationEmail;
}

export async function handleNegotiatePost(
  request: Request,
  deps: NegotiatePostDeps = {}
): Promise<Response> {
  return handleProtectedJsonPost<NegotiationRequestInput, NegotiationEmail>({
    request,
    scope: 'negotiate',
    limiter: deps.rateLimiter ?? negotiateRateLimiter,
    validate: validateNegotiateRequest,
    maxBodyBytes: MAX_NEGOTIATE_BODY_BYTES,
    execute: (data) => (deps.negotiate ?? generateNegotiationEmail)(data),
    errorFallback: 'Unable to generate negotiation email.',
  });
}
