/**
 * Pure SSE frame parser, stream state reducer, and timeline builder for `/api/analyze/stream`.
 * Zero React or browser-only dependencies so Node tests can exercise all SSE logic directly.
 */

import type {
  AuditReport,
  AuditStreamEvent,
  ContractType,
  Lang,
  RiskFinding,
} from './types';

export type AuditStreamPhase =
  | 'idle'
  | 'connecting'
  | 'pii_redacted'
  | 'segmented'
  | 'finding_detected'
  | 'citations_verified'
  | 'report_ready'
  | 'error'
  | 'aborted';

export interface AuditStreamErrorPayload {
  type: 'error';
  code?: string;
  error: string;
  timestamp?: string;
}

export type InboundAuditSseEvent = AuditStreamEvent | AuditStreamErrorPayload;

export interface ParsedSseFrame {
  id?: string;
  event: string;
  data: unknown;
}

export interface AuditStreamState {
  phase: AuditStreamPhase;
  isStreaming: boolean;
  fileName: string;
  redactedCount: number;
  redactPii: boolean;
  zeroRetention: boolean;
  contractType?: ContractType;
  paragraphCount: number;
  pageCount: number;
  streamedFindings: RiskFinding[];
  verifiedCount: number;
  missingClauseCount: number;
  liveRiskScore?: number;
  mode?: 'ai' | 'deterministic';
  report: AuditReport | null;
  error: string | null;
  retryAfterSeconds?: number;
}

export type TimelineStepId =
  | 'pii_redacted'
  | 'segmented'
  | 'finding_detected'
  | 'citations_verified';

export type TimelineStepStatus = 'pending' | 'active' | 'done' | 'error';

export interface AuditStreamTimelineStep {
  id: TimelineStepId;
  label: string;
  detail?: string;
  status: TimelineStepStatus;
}

export class AuditStreamHttpError extends Error {
  readonly status: number;
  readonly retryAfterSeconds?: number;

  constructor(message: string, status: number, retryAfterSeconds?: number) {
    super(message);
    this.name = 'AuditStreamHttpError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function createInitialAuditStreamState(fileName = ''): AuditStreamState {
  return {
    phase: 'idle',
    isStreaming: false,
    fileName,
    redactedCount: 0,
    redactPii: true,
    zeroRetention: true,
    contractType: undefined,
    paragraphCount: 0,
    pageCount: 0,
    streamedFindings: [],
    verifiedCount: 0,
    missingClauseCount: 0,
    liveRiskScore: undefined,
    mode: undefined,
    report: null,
    error: null,
    retryAfterSeconds: undefined,
  };
}

/**
 * Parses complete SSE blocks from an accumulated text buffer, returning the remaining partial block.
 */
export function parseSseChunk(buffer: string): {
  frames: ParsedSseFrame[];
  remainder: string;
} {
  const normalized = buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split('\n\n');
  const remainder = blocks.pop() ?? '';
  const frames: ParsedSseFrame[] = [];

  for (const block of blocks) {
    if (!block.trim()) continue;

    let id: string | undefined;
    let event = 'message';
    const dataLines: string[] = [];

    for (const rawLine of block.split('\n')) {
      if (!rawLine || rawLine.startsWith(':')) {
        continue;
      }

      const colonIdx = rawLine.indexOf(':');
      const field = colonIdx === -1 ? rawLine : rawLine.slice(0, colonIdx);
      let value = colonIdx === -1 ? '' : rawLine.slice(colonIdx + 1);
      if (value.startsWith(' ')) {
        value = value.slice(1);
      }

      if (field === 'id') {
        id = value;
      } else if (field === 'event') {
        event = value || 'message';
      } else if (field === 'data') {
        dataLines.push(value);
      }
    }

    if (dataLines.length === 0) continue;
    const rawData = dataLines.join('\n');

    try {
      const parsed = JSON.parse(rawData) as unknown;
      frames.push({ id, event, data: parsed });
    } catch {
      // Ignore malformed non-JSON frame payloads safely
    }
  }

  return { frames, remainder };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates and narrows a parsed SSE frame into a typed ClauseGuard stream event.
 */
export function toInboundAuditSseEvent(frame: ParsedSseFrame): InboundAuditSseEvent | null {
  if (!isRecord(frame.data)) return null;
  const eventType = typeof frame.data.type === 'string' ? frame.data.type : frame.event;

  switch (eventType) {
    case 'pii_redacted':
    case 'segmented':
    case 'finding_detected':
    case 'citations_verified':
    case 'report_ready':
      return frame.data as unknown as AuditStreamEvent;
    case 'error': {
      const msg =
        typeof frame.data.error === 'string' && frame.data.error.trim().length > 0
          ? frame.data.error.trim()
          : 'Streaming audit failed.';
      return {
        type: 'error',
        code: typeof frame.data.code === 'string' ? frame.data.code : undefined,
        error: msg,
        timestamp: typeof frame.data.timestamp === 'string' ? frame.data.timestamp : undefined,
      };
    }
    default:
      return null;
  }
}

/**
 * Pure immutable state transition for each inbound SSE audit event.
 */
export function applyAuditStreamEvent(
  state: AuditStreamState,
  event: InboundAuditSseEvent
): AuditStreamState {
  switch (event.type) {
    case 'pii_redacted':
      return {
        ...state,
        phase: 'pii_redacted',
        redactedCount: event.redactedCount,
        redactPii: event.redactPii,
        zeroRetention: event.zeroRetention,
      };

    case 'segmented':
      return {
        ...state,
        phase: 'segmented',
        contractType: event.contractType,
        paragraphCount: event.paragraphCount,
        pageCount: event.pageCount,
      };

    case 'finding_detected': {
      const alreadyExists = state.streamedFindings.some((f) => f.id === event.finding.id);
      const streamedFindings = alreadyExists
        ? state.streamedFindings
        : [...state.streamedFindings, event.finding];
      return {
        ...state,
        phase: 'finding_detected',
        mode: event.source,
        streamedFindings,
      };
    }

    case 'citations_verified':
      return {
        ...state,
        phase: 'citations_verified',
        verifiedCount: event.verifiedCount,
        missingClauseCount: event.missingClauseCount,
        liveRiskScore: event.riskScore,
        mode: event.mode,
      };

    case 'report_ready':
      return {
        ...state,
        phase: 'report_ready',
        isStreaming: false,
        liveRiskScore: event.report.riskScore,
        mode: event.report.mode,
        report: event.report,
        error: null,
      };

    case 'error':
      return {
        ...state,
        phase: 'error',
        isStreaming: false,
        error: event.error,
      };
  }
}

const STEP_ORDER: readonly TimelineStepId[] = [
  'pii_redacted',
  'segmented',
  'finding_detected',
  'citations_verified',
];

function resolveActiveStepIndex(phase: AuditStreamPhase): number {
  switch (phase) {
    case 'connecting':
      return 0;
    case 'pii_redacted':
      return 1;
    case 'segmented':
      return 2;
    case 'finding_detected':
      return 2;
    case 'citations_verified':
      return 3;
    case 'report_ready':
      return 4;
    default:
      return -1;
  }
}

/**
 * Builds the localized 4-stage live SSE timeline from current stream state.
 */
export function buildStreamTimelineSteps(
  state: AuditStreamState,
  lang: Lang
): AuditStreamTimelineStep[] {
  const activeIndex = resolveActiveStepIndex(state.phase);
  const labels: Record<TimelineStepId, string> =
    lang === 'fr'
      ? {
          pii_redacted: 'Anonymisation PII & mémoire vive',
          segmented: 'Découpage articles & playbooks',
          finding_detected: 'Détection des clauses à risque',
          citations_verified: 'Vérification citations & score',
        }
      : {
          pii_redacted: 'PII redaction & volatile RAM',
          segmented: 'Clause segmentation & playbooks',
          finding_detected: 'Risk clause detection',
          citations_verified: 'Quote verification & risk score',
        };

  const details: Record<TimelineStepId, string | undefined> = {
    pii_redacted:
      activeIndex > 0
        ? lang === 'fr'
          ? `${state.redactedCount} donnée(s) masquée(s)`
          : `${state.redactedCount} PII item(s) masked`
        : undefined,
    segmented:
      activeIndex > 1
        ? lang === 'fr'
          ? `${state.paragraphCount} paragraphe(s) • ${state.pageCount} p.`
          : `${state.paragraphCount} paragraph(s) • ${state.pageCount} p.`
        : undefined,
    finding_detected:
      state.streamedFindings.length > 0
        ? lang === 'fr'
          ? `${state.streamedFindings.length} alerte(s) détectée(s)`
          : `${state.streamedFindings.length} finding(s) detected`
        : undefined,
    citations_verified:
      state.liveRiskScore !== undefined
        ? lang === 'fr'
          ? `${state.verifiedCount} citation(s) vérifiée(s) • Score ${Math.round(state.liveRiskScore)}/100`
          : `${state.verifiedCount} quote(s) verified • Score ${Math.round(state.liveRiskScore)}/100`
        : undefined,
  };

  return STEP_ORDER.map((id, idx) => {
    let status: TimelineStepStatus = 'pending';
    if (state.phase === 'error') {
      if (details[id] !== undefined) status = 'done';
      else if (idx === 0 || details[STEP_ORDER[idx - 1]] !== undefined) status = 'error';
    } else if (activeIndex >= 4 || idx < activeIndex) {
      status = 'done';
    } else if (idx === activeIndex) {
      status = 'active';
    }

    return {
      id,
      label: labels[id],
      detail: details[id],
      status,
    };
  });
}

export function buildRateLimitMessage(lang: Lang, waitSeconds?: number): string {
  if (lang === 'fr') {
    return `Limite de requêtes atteinte. Réessayez dans ${
      waitSeconds && waitSeconds > 0 ? `${waitSeconds} s` : 'quelques secondes'
    }.`;
  }
  return `Rate limit reached. Please retry in ${
    waitSeconds && waitSeconds > 0 ? `${waitSeconds}s` : 'a few seconds'
  }.`;
}

/**
 * Consumes an SSE `Response` from `POST /api/analyze/stream`, dispatching parsed events
 * incrementally and resolving with the final `AuditReport`.
 */
export async function consumeAuditSseStream(
  response: Response,
  options: {
    lang: Lang;
    signal?: AbortSignal;
    onEvent?: (event: InboundAuditSseEvent) => void;
  }
): Promise<AuditReport> {
  if (!response.ok) {
    const errPayload = (await response.json().catch(() => ({}))) as {
      error?: string;
      retryAfterSeconds?: number;
    };
    if (response.status === 429) {
      const retryHeader = response.headers.get('Retry-After');
      const parsedHeader = retryHeader ? Number.parseInt(retryHeader, 10) : undefined;
      const waitSeconds =
        errPayload.retryAfterSeconds ??
        (parsedHeader && Number.isFinite(parsedHeader) ? parsedHeader : undefined);
      throw new AuditStreamHttpError(
        buildRateLimitMessage(options.lang, waitSeconds),
        429,
        waitSeconds
      );
    }
    throw new AuditStreamHttpError(
      errPayload.error ??
        (options.lang === 'fr'
          ? 'Erreur lors du streaming de l’audit.'
          : 'Failed to stream contract audit.'),
      response.status
    );
  }

  if (!response.body) {
    throw new Error(
      options.lang === 'fr'
        ? 'Flux SSE indisponible depuis le serveur.'
        : 'SSE response stream is unavailable.'
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finalReport: AuditReport | null = null;

  const abortListener = () => {
    void reader.cancel().catch(() => {});
  };
  options.signal?.addEventListener('abort', abortListener, { once: true });

  const processBuffer = (flushFinal: boolean) => {
    const { frames, remainder } = parseSseChunk(flushFinal ? `${buffer}\n\n` : buffer);
    buffer = remainder;

    for (const frame of frames) {
      const event = toInboundAuditSseEvent(frame);
      if (!event) continue;

      options.onEvent?.(event);

      if (event.type === 'error') {
        throw new Error(event.error);
      }
      if (event.type === 'report_ready') {
        finalReport = event.report;
      }
    }
  };

  try {
    while (true) {
      if (options.signal?.aborted) {
        const abortErr = new Error('Audit stream aborted.');
        abortErr.name = 'AbortError';
        throw abortErr;
      }

      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      processBuffer(false);
    }

    buffer += decoder.decode();
    processBuffer(true);

    if (!finalReport) {
      throw new Error(
        options.lang === 'fr'
          ? 'Le flux d’audit s’est interrompu avant la fin de l’analyse.'
          : 'Audit stream closed before producing a final report.'
      );
    }

    return finalReport;
  } finally {
    options.signal?.removeEventListener('abort', abortListener);
    reader.releaseLock();
  }
}
