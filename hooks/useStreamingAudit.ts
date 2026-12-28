'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AuditStreamHttpError,
  applyAuditStreamEvent,
  consumeAuditSseStream,
  createInitialAuditStreamState,
  type AuditStreamState,
} from '@/lib/domain/audit-stream';
import type {
  AuditReport,
  ContractRole,
  CustomPlaybookPolicy,
  Lang,
} from '@/lib/types';

export interface StartStreamingAuditInput {
  text: string;
  fileName: string;
  role: ContractRole;
  zeroRetention: boolean;
  redactPii: boolean;
  lang: Lang;
  playbookPolicy?: CustomPlaybookPolicy;
}

export type StreamingAuditOutcome =
  | { status: 'completed'; report: AuditReport }
  | { status: 'aborted' }
  | { status: 'error'; message: string; retryAfterSeconds?: number };

/**
 * React hook orchestrating real-time SSE audits against `POST /api/analyze/stream`
 * with `AbortController` cancellation and live event state updates.
 */
export function useStreamingAudit() {
  const [streamState, setStreamState] = useState<AuditStreamState>(() =>
    createInitialAuditStreamState()
  );
  const abortControllerRef = useRef<AbortController | null>(null);

  const cancelAudit = useCallback(() => {
    const controller = abortControllerRef.current;
    if (controller) {
      abortControllerRef.current = null;
      controller.abort();
    }
    setStreamState((prev) => ({
      ...prev,
      phase: 'aborted',
      isStreaming: false,
    }));
  }, []);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const startAudit = useCallback(
    async (input: StartStreamingAuditInput): Promise<StreamingAuditOutcome> => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;

      setStreamState({
        ...createInitialAuditStreamState(input.fileName),
        phase: 'connecting',
        isStreaming: true,
        redactPii: input.redactPii,
        zeroRetention: input.zeroRetention,
      });

      try {
        const response = await fetch('/api/analyze/stream', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: JSON.stringify({
            text: input.text,
            fileName: input.fileName,
            role: input.role,
            zeroRetention: input.zeroRetention,
            redactPii: input.redactPii,
            lang: input.lang,
            ...(input.playbookPolicy ? { playbookPolicy: input.playbookPolicy } : {}),
          }),
          signal: controller.signal,
        });

        const report = await consumeAuditSseStream(response, {
          lang: input.lang,
          signal: controller.signal,
          onEvent: (event) => {
            setStreamState((prev) => applyAuditStreamEvent(prev, event));
          },
        });

        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }

        return { status: 'completed', report };
      } catch (err: unknown) {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }

        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
          setStreamState((prev) => ({
            ...prev,
            phase: 'aborted',
            isStreaming: false,
          }));
          return { status: 'aborted' };
        }

        const message =
          err instanceof Error
            ? err.message
            : input.lang === 'fr'
              ? 'Impossible de contacter le moteur d’audit.'
              : 'Unable to reach the audit engine.';
        const retryAfterSeconds =
          err instanceof AuditStreamHttpError ? err.retryAfterSeconds : undefined;

        setStreamState((prev) => ({
          ...prev,
          phase: 'error',
          isStreaming: false,
          error: message,
          retryAfterSeconds,
        }));

        return { status: 'error', message, retryAfterSeconds };
      }
    },
    []
  );

  return {
    streamState,
    startAudit,
    cancelAudit,
  };
}
