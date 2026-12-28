/**
 * Typed Groq Chat Completions infrastructure adapter.
 * Enforces bounded per-attempt timeouts, selective retries on transient errors,
 * envelope validation, and schema verification without leaking secrets.
 */

import type {
  ClauseParagraph,
  ContractRole,
  ContractType,
  CustomPlaybookPolicy,
  Lang,
} from '../domain/types';
import { formatPlaybookPolicyPromptGuidance } from '../domain/playbook-policy';
import type { ValidatedGroqAuditResponse, ValidationResult } from '../validation/schemas';

export const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';
export const DEFAULT_GROQ_MODEL = 'llama-3.3-70b-versatile';
export const DEFAULT_GROQ_TIMEOUT_MS = 14_000;
export const DEFAULT_GROQ_MAX_RETRIES = 1;
export const DEFAULT_GROQ_RETRY_DELAY_MS = 350;
export const MAX_GROQ_PROMPT_CHARS = 28_000;
export const MAX_GROQ_RETRY_DELAY_MS = 5_000;

export interface GroqContractAuditParams {
  paragraphs: readonly ClauseParagraph[];
  contractType: ContractType;
  role: ContractRole;
  lang: Lang;
  playbookPolicy?: CustomPlaybookPolicy;
}

export interface GroqClientOptions {
  apiKey?: string;
  model?: string;
  temperature?: number;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  endpointUrl?: string;
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
  parseResponse?: (rawContent: string) => ValidationResult<ValidatedGroqAuditResponse>;
}

export type GroqAuditOutcome =
  | { status: 'skipped'; reason: 'missing_api_key' }
  | { status: 'ok'; data: ValidatedGroqAuditResponse; model: string; attempts: number }
  | {
      status: 'error';
      error: string;
      retryable: boolean;
      httpStatus?: number;
      attempts: number;
    };

interface RawGroqEnvelope {
  model?: unknown;
  choices?: Array<{
    message?: {
      content?: unknown;
    };
  }>;
}

export function isRetryableGroqStatus(status: number): boolean {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

export function parseRetryAfterMs(
  headerValue: string | null,
  maxDelayMs = MAX_GROQ_RETRY_DELAY_MS
): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(maxDelayMs, Math.round(seconds * 1000));
  }

  const targetDateMs = Date.parse(trimmed);
  if (Number.isFinite(targetDateMs)) {
    return Math.min(maxDelayMs, Math.max(0, targetDateMs - Date.now()));
  }

  return null;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function formatNumberedContractPrompt(
  paragraphs: readonly ClauseParagraph[],
  maxChars = MAX_GROQ_PROMPT_CHARS
): string {
  return paragraphs
    .map((p) => `[P${p.page}:§${p.paragraph}] ${p.text}`)
    .join('\n\n')
    .slice(0, Math.max(0, maxChars));
}

export function buildGroqAuditSystemPrompt(params: {
  contractType: ContractType;
  role: ContractRole;
  lang: Lang;
  playbookPolicy?: CustomPlaybookPolicy;
}): string {
  const policyGuidance = formatPlaybookPolicyPromptGuidance(
    params.playbookPolicy,
    params.lang
  );

  if (params.lang === 'fr') {
    return `Tu es ClauseGuard IA, un juriste senior expert en audit de contrats français et européens. Analyse le contrat fourni du point de vue du rôle "${params.role}" (type: "${params.contractType}").
Réponds UNIQUEMENT en JSON valide respectant strictement ce schéma:
{
  "summaryPoints": ["point 1", "point 2", "point 3"],
  "financialHeadline": "résumé chiffré court de l'exposition financière",
  "findings": [
    {
      "severity": "CRITICAL" | "MEDIUM" | "INFO",
      "category": "ip" | "liability" | "payment" | "termination" | "confidentiality" | "compliance",
      "title": "titre clair du risque",
      "articleRef": "Article X - ...",
      "page": 1,
      "paragraph": 2,
      "exactQuote": "citation EXACTE copiée mot pour mot du texte source (vide si isMissingClause=true)",
      "plainImpact": "explication claire en langage courant de l'impact concret",
      "financialExposure": "exposition financière estimée",
      "suggestedRedline": "proposition de reformulation juridique prête à copier-coller",
      "isMissingClause": false
    }
  ]
}
Ne jamais inventer de citation: exactQuote doit être un extrait verbatim du contrat.${policyGuidance}`;
  }

  return `You are ClauseGuard IA, a senior commercial & legal counsel auditing a contract from the perspective of "${params.role}" (contract type: "${params.contractType}").
Respond ONLY with valid JSON strictly following this schema:
{
  "summaryPoints": ["point 1", "point 2", "point 3"],
  "financialHeadline": "short quantified financial exposure headline",
  "findings": [
    {
      "severity": "CRITICAL" | "MEDIUM" | "INFO",
      "category": "ip" | "liability" | "payment" | "termination" | "confidentiality" | "compliance",
      "title": "clear risk title",
      "articleRef": "Article X - ...",
      "page": 1,
      "paragraph": 2,
      "exactQuote": "EXACT verbatim substring copied from the contract (empty string if isMissingClause=true)",
      "plainImpact": "plain-language explanation of the real-world impact",
      "financialExposure": "estimated financial exposure",
      "suggestedRedline": "ready-to-use balanced replacement clause",
      "isMissingClause": false
    }
  ]
}
Never hallucinate quotes: exactQuote must appear verbatim in the source contract.${policyGuidance}`;
}

function isAbortLikeError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { name?: unknown; message?: unknown };
  return (
    err.name === 'AbortError' ||
    (typeof err.message === 'string' && /abort/i.test(err.message))
  );
}

/**
 * Calls Groq Chat Completions to audit a contract, applying per-attempt timeouts,
 * selective retries, and strict response parsing.
 */
export async function requestGroqContractAudit(
  params: GroqContractAuditParams,
  options: GroqClientOptions = {}
): Promise<GroqAuditOutcome> {
  const apiKey = (options.apiKey ?? process.env.GROQ_API_KEY ?? '').trim();
  if (!apiKey) {
    return { status: 'skipped', reason: 'missing_api_key' };
  }

  if (options.signal?.aborted) {
    return {
      status: 'error',
      error: 'Groq audit request was aborted.',
      retryable: false,
      attempts: 0,
    };
  }

  const fetchFn = options.fetchFn ?? fetch;
  const sleepFn = options.sleepFn ?? defaultSleep;
  const endpointUrl = options.endpointUrl ?? GROQ_CHAT_COMPLETIONS_URL;
  const model = options.model ?? DEFAULT_GROQ_MODEL;
  const temperature = options.temperature ?? 0.15;
  const timeoutMs = Math.max(50, options.timeoutMs ?? DEFAULT_GROQ_TIMEOUT_MS);
  const maxRetries = Math.max(
    0,
    Math.min(3, Math.trunc(options.maxRetries ?? DEFAULT_GROQ_MAX_RETRIES))
  );
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? DEFAULT_GROQ_RETRY_DELAY_MS);
  const parseResponse = options.parseResponse;

  const systemPrompt = buildGroqAuditSystemPrompt({
    contractType: params.contractType,
    role: params.role,
    lang: params.lang,
    playbookPolicy: params.playbookPolicy,
  });
  const numberedDoc = formatNumberedContractPrompt(params.paragraphs);

  const requestBody = JSON.stringify({
    model,
    temperature,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: numberedDoc },
    ],
  });

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const attemptNumber = attempt + 1;
    const controller = new AbortController();
    let timedOut = false;

    const onCallerAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onCallerAbort, { once: true });

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetchFn(endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: requestBody,
        signal: controller.signal,
      });

      if (!response.ok) {
        const retryable = isRetryableGroqStatus(response.status);
        if (retryable && attempt < maxRetries) {
          const retryAfter = parseRetryAfterMs(response.headers?.get?.('retry-after') ?? null);
          await sleepFn(retryAfter ?? retryDelayMs * 2 ** attempt);
          continue;
        }
        return {
          status: 'error',
          error: `Groq API returned HTTP ${response.status}.`,
          retryable,
          httpStatus: response.status,
          attempts: attemptNumber,
        };
      }

      let envelope: RawGroqEnvelope;
      try {
        envelope = (await response.json()) as RawGroqEnvelope;
      } catch {
        return {
          status: 'error',
          error: 'Groq API returned malformed JSON envelope.',
          retryable: false,
          attempts: attemptNumber,
        };
      }

      const rawContent = envelope?.choices?.[0]?.message?.content;
      if (typeof rawContent !== 'string' || rawContent.trim().length === 0) {
        return {
          status: 'error',
          error: 'Groq API response did not include message content.',
          retryable: false,
          attempts: attemptNumber,
        };
      }

      if (!parseResponse) {
        return {
          status: 'error',
          error: 'No response schema validator provided to Groq client.',
          retryable: false,
          attempts: attemptNumber,
        };
      }

      const validated = parseResponse(rawContent);
      if (!validated.ok) {
        return {
          status: 'error',
          error: validated.error,
          retryable: false,
          attempts: attemptNumber,
        };
      }

      return {
        status: 'ok',
        data: validated.data,
        model: typeof envelope.model === 'string' && envelope.model.trim() ? envelope.model : model,
        attempts: attemptNumber,
      };
    } catch (error: unknown) {
      if (options.signal?.aborted) {
        return {
          status: 'error',
          error: 'Groq audit request was aborted by caller.',
          retryable: false,
          attempts: attemptNumber,
        };
      }

      const isTimeout = timedOut || isAbortLikeError(error);
      if (attempt < maxRetries) {
        await sleepFn(retryDelayMs * 2 ** attempt);
        continue;
      }

      return {
        status: 'error',
        error: isTimeout
          ? `Groq request timed out after ${timeoutMs}ms.`
          : 'Network error while contacting Groq API.',
        retryable: true,
        attempts: attemptNumber,
      };
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onCallerAbort);
    }
  }

  return {
    status: 'error',
    error: 'Groq request failed after exhausting retries.',
    retryable: false,
    attempts: maxRetries + 1,
  };
}
