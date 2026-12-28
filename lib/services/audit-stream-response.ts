/**
 * Server-Sent Events (SSE) HTTP adapter for real-time contract audit streaming.
 * Wraps `streamContractAudit` inside the shared API security guard and manages
 * client disconnect / AbortSignal propagation, keepalive comments, and safe error frames.
 */

import type { AuditReport, AuditStreamEvent } from '../domain/types';
import {
  MAX_ANALYZE_BODY_BYTES,
  createJsonApiResponse,
  guardJsonPostRequest,
  sanitizeApiError,
  type ApiErrorCode,
} from '../security/api-guard';
import { analyzeRateLimiter, type SlidingWindowRateLimiter } from '../security/rate-limiter';
import { validateAnalyzeRequest } from '../validation/schemas';
import { streamContractAudit, type AuditOrchestratorOptions } from './audit-orchestrator';

export const DEFAULT_SSE_HEARTBEAT_MS = 15_000;

export interface AuditStreamErrorEvent {
  type: 'error';
  code: ApiErrorCode;
  error: string;
  timestamp: string;
}

export interface AnalyzeStreamPostDeps {
  rateLimiter?: SlidingWindowRateLimiter;
  streamAudit?: (
    params: Parameters<typeof streamContractAudit>[0],
    options?: AuditOrchestratorOptions
  ) => AsyncGenerator<AuditStreamEvent, AuditReport, void>;
  orchestratorOptions?: Omit<AuditOrchestratorOptions, 'signal'>;
  heartbeatMs?: number;
}

/**
 * Formats a single Server-Sent Events frame (`id`, `event`, `data`).
 */
export function formatSseFrame(eventName: string, data: unknown, id?: number): string {
  const safeEvent = eventName.replace(/[\r\n]+/g, '').trim() || 'message';
  const lines: string[] = [];
  if (id !== undefined && Number.isInteger(id) && id >= 0) {
    lines.push(`id: ${id}`);
  }
  lines.push(`event: ${safeEvent}`);
  lines.push(`data: ${JSON.stringify(data)}`);
  return `${lines.join('\n')}\n\n`;
}

/**
 * Formats an SSE comment line (used for initial flush and keepalive heartbeats).
 */
export function formatSseComment(comment: string): string {
  const safeComment = comment.replace(/[\r\n]+/g, ' ').trim();
  return `: ${safeComment}\n\n`;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

/**
 * Handles `POST /api/analyze/stream` requests:
 * - Enforces sliding-window rate limits (`429` + `Retry-After`), `application/json` (`415`),
 *   bounded payload size (`413`), and strict schema validation (`400`)
 * - Streams `pii_redacted`, `segmented`, `finding_detected`, `citations_verified`, and `report_ready`
 * - Propagates `request.signal` and stream cancellation to abort upstream AI work cleanly
 */
export async function handleAnalyzeStreamPost(
  request: Request,
  deps: AnalyzeStreamPostDeps = {}
): Promise<Response> {
  const guard = await guardJsonPostRequest({
    request,
    scope: 'analyze',
    limiter: deps.rateLimiter ?? analyzeRateLimiter,
    validate: validateAnalyzeRequest,
    maxBodyBytes: MAX_ANALYZE_BODY_BYTES,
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

  const encoder = new TextEncoder();
  const streamAbortController = new AbortController();
  const heartbeatMs = deps.heartbeatMs ?? DEFAULT_SSE_HEARTBEAT_MS;

  const onRequestAbort = () => {
    streamAbortController.abort(request.signal.reason);
  };

  if (request.signal.aborted) {
    streamAbortController.abort(request.signal.reason);
  } else {
    request.signal.addEventListener('abort', onRequestAbort, { once: true });
  }

  let closed = false;
  let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
  let iterator: AsyncGenerator<AuditStreamEvent, AuditReport, void> | undefined;

  const cleanup = () => {
    if (heartbeatTimer !== undefined) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = undefined;
    }
    request.signal.removeEventListener('abort', onRequestAbort);
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let eventId = 0;

      const safeEnqueue = (chunk: string): boolean => {
        if (closed) return false;
        try {
          controller.enqueue(encoder.encode(chunk));
          return true;
        } catch {
          closed = true;
          return false;
        }
      };

      const safeClose = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // Stream may already be closed or cancelled.
        }
      };

      safeEnqueue(formatSseComment('connected'));

      if (heartbeatMs > 0) {
        heartbeatTimer = setInterval(() => {
          if (!safeEnqueue(formatSseComment('keepalive'))) {
            cleanup();
          }
        }, heartbeatMs);
      }

      try {
        const runner = deps.streamAudit ?? streamContractAudit;
        iterator = runner(guard.data, {
          ...deps.orchestratorOptions,
          signal: streamAbortController.signal,
        });

        while (!closed && !streamAbortController.signal.aborted) {
          const next = await iterator.next();
          if (next.done) break;
          eventId += 1;
          if (!safeEnqueue(formatSseFrame(next.value.type, next.value, eventId))) {
            break;
          }
        }
      } catch (error: unknown) {
        if (!closed && !streamAbortController.signal.aborted && !isAbortError(error)) {
          const sanitized = sanitizeApiError(error, 'Unable to stream contract audit.');
          eventId += 1;
          const errorEvent: AuditStreamErrorEvent = {
            type: 'error',
            code: sanitized.code,
            error: sanitized.message,
            timestamp: new Date().toISOString(),
          };
          safeEnqueue(formatSseFrame('error', errorEvent, eventId));
        }
      } finally {
        cleanup();
        if (iterator) {
          await iterator.return(undefined as unknown as AuditReport).catch(() => {});
        }
        safeClose();
      }
    },
    cancel() {
      closed = true;
      streamAbortController.abort('Client disconnected');
      cleanup();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      ...guard.headers,
      'Content-Type': 'text/event-stream; charset=utf-8',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'X-Zero-Retention': guard.data.zeroRetention ? 'enforced' : 'standard',
    },
  });
}
