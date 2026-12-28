/**
 * Strict runtime validators for API requests and Groq AI JSON responses.
 * Pure TypeScript with zero framework or external runtime dependencies.
 */

import type {
  AnalyzeContractInput,
  AuditReport,
  ContractRole,
  ContractType,
  CustomPlaybookPolicy,
  Lang,
  NegotiationRequestInput,
  NegotiationTone,
  RiskCategory,
  RiskFinding,
  RiskSeverity,
} from '../domain/types';
import { normalizePlaybookPolicy } from '../domain/playbook-policy';

export const MIN_CONTRACT_TEXT_LENGTH = 20;
export const MAX_CONTRACT_TEXT_LENGTH = 250_000;
export const MAX_FILE_NAME_LENGTH = 180;
export const MAX_FINDING_ID_LENGTH = 128;
export const MAX_FINDING_FIELD_LENGTH = 8_000;
export const MAX_SELECTED_FINDING_IDS = 200;
export const MAX_REPORT_FINDINGS = 200;
export const MAX_REPORT_PARAGRAPHS = 5_000;
export const MAX_GROQ_FINDINGS = 50;
export const MAX_SUMMARY_POINTS = 4;

const ANALYZE_ALLOWED_KEYS: ReadonlySet<string> = new Set([
  'text',
  'fileName',
  'role',
  'contractType',
  'zeroRetention',
  'redactPii',
  'lang',
  'playbookPolicy',
]);

const NEGOTIATE_ALLOWED_KEYS: ReadonlySet<string> = new Set([
  'report',
  'selectedFindingIds',
  'tone',
  'lang',
]);

const VALID_ROLES: ReadonlySet<string> = new Set<ContractRole>([
  'freelancer',
  'tenant',
  'client',
  'employee',
]);

const VALID_CONTRACT_TYPES: ReadonlySet<string> = new Set<ContractType>([
  'freelance',
  'lease',
  'employment',
  'nda',
]);

const VALID_SEVERITIES: ReadonlySet<string> = new Set<RiskSeverity>([
  'CRITICAL',
  'MEDIUM',
  'INFO',
]);

const VALID_CATEGORIES: ReadonlySet<string> = new Set<RiskCategory>([
  'ip',
  'liability',
  'payment',
  'termination',
  'confidentiality',
  'compliance',
]);

const VALID_TONES: ReadonlySet<string> = new Set<NegotiationTone>([
  'diplomatic',
  'firm',
  'legal',
]);

const VALID_LANGS: ReadonlySet<string> = new Set<Lang>(['fr', 'en']);

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: 400 | 413; error: string };

export interface ValidatedGroqFinding {
  severity: RiskSeverity;
  category?: RiskCategory;
  title: string;
  articleRef: string;
  page: number;
  paragraph: number;
  exactQuote: string;
  plainImpact: string;
  financialExposure: string;
  suggestedRedline: string;
  isMissingClause: boolean;
}

export interface ValidatedGroqAuditResponse {
  summaryPoints: string[];
  financialHeadline: string;
  findings: ValidatedGroqFinding[];
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const FORBIDDEN_OBJECT_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

function findUnexpectedKey(
  record: Record<string, unknown>,
  allowedKeys: ReadonlySet<string>
): string | null {
  for (const key of Object.getOwnPropertyNames(record)) {
    if (FORBIDDEN_OBJECT_KEYS.has(key) || !allowedKeys.has(key)) {
      return key;
    }
  }
  return null;
}

function sanitizeFileName(raw: unknown): string {
  if (typeof raw !== 'string') return 'contract.txt';
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[\\/]+/g, '_')
    .trim()
    .slice(0, MAX_FILE_NAME_LENGTH);
  return cleaned.length > 0 && cleaned !== '.' && cleaned !== '..' ? cleaned : 'contract.txt';
}

function fail<T>(status: 400 | 413, error: string): ValidationResult<T> {
  return { ok: false, status, error };
}

function cleanString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function parsePositiveInt(value: unknown, fallback = 1): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const rounded = Math.trunc(value);
  return rounded >= 1 ? rounded : fallback;
}

export function normalizeRiskSeverity(value: unknown): RiskSeverity {
  if (typeof value === 'string') {
    const normalized = value.trim().toUpperCase();
    if (VALID_SEVERITIES.has(normalized)) {
      return normalized as RiskSeverity;
    }
  }
  return 'MEDIUM';
}

function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

/**
 * Validates and normalizes `POST /api/analyze` request payloads.
 */
export function validateAnalyzeRequest(input: unknown): ValidationResult<AnalyzeContractInput> {
  if (!isPlainRecord(input)) {
    return fail(400, 'Request body must be a JSON object.');
  }

  const unexpectedKey = findUnexpectedKey(input, ANALYZE_ALLOWED_KEYS);
  if (unexpectedKey !== null) {
    return fail(400, `Unexpected field "${unexpectedKey}" in analyze request.`);
  }

  if (typeof input.text !== 'string' || input.text.trim().length < MIN_CONTRACT_TEXT_LENGTH) {
    return fail(
      400,
      `Contract text must be a string of at least ${MIN_CONTRACT_TEXT_LENGTH} characters.`
    );
  }

  if (input.text.includes('\u0000')) {
    return fail(400, 'Contract text contains invalid null bytes.');
  }

  if (input.text.length > MAX_CONTRACT_TEXT_LENGTH) {
    return fail(413, 'Contract text exceeds maximum supported length (250,000 characters).');
  }

  if (input.fileName !== undefined && input.fileName !== null && typeof input.fileName !== 'string') {
    return fail(400, 'fileName must be a string.');
  }
  if (typeof input.fileName === 'string' && input.fileName.includes('\u0000')) {
    return fail(400, 'fileName contains invalid null bytes.');
  }
  const fileName = sanitizeFileName(input.fileName);

  let role: ContractRole = 'freelancer';
  if (input.role !== undefined && input.role !== null) {
    if (typeof input.role !== 'string' || !VALID_ROLES.has(input.role)) {
      return fail(400, 'role must be one of: freelancer, tenant, client, employee.');
    }
    role = input.role as ContractRole;
  }

  let contractType: ContractType | undefined;
  if (input.contractType !== undefined && input.contractType !== null) {
    if (typeof input.contractType !== 'string' || !VALID_CONTRACT_TYPES.has(input.contractType)) {
      return fail(400, 'contractType must be one of: freelance, lease, employment, nda.');
    }
    contractType = input.contractType as ContractType;
  }

  if (input.zeroRetention !== undefined && typeof input.zeroRetention !== 'boolean') {
    return fail(400, 'zeroRetention must be a boolean.');
  }
  const zeroRetention = input.zeroRetention ?? true;

  if (input.redactPii !== undefined && typeof input.redactPii !== 'boolean') {
    return fail(400, 'redactPii must be a boolean.');
  }
  const redactPii = input.redactPii ?? true;

  let lang: Lang = 'fr';
  if (input.lang !== undefined && input.lang !== null) {
    if (typeof input.lang !== 'string' || !VALID_LANGS.has(input.lang)) {
      return fail(400, 'lang must be one of: fr, en.');
    }
    lang = input.lang as Lang;
  }

  let playbookPolicy: CustomPlaybookPolicy | undefined;
  if (input.playbookPolicy !== undefined && input.playbookPolicy !== null) {
    if (!isPlainRecord(input.playbookPolicy)) {
      return fail(400, 'playbookPolicy must be a JSON object.');
    }
    playbookPolicy = normalizePlaybookPolicy(input.playbookPolicy);
  }

  return {
    ok: true,
    data: {
      text: input.text,
      fileName,
      role,
      contractType,
      zeroRetention,
      redactPii,
      lang,
      ...(playbookPolicy ? { playbookPolicy } : {}),
    },
  };
}

function isBoundedOptionalString(value: unknown, maxLength: number): boolean {
  return value === undefined || (typeof value === 'string' && value.length <= maxLength);
}

function isValidFindingItem(value: unknown): value is RiskFinding {
  if (!isPlainRecord(value)) return false;
  if (
    typeof value.id !== 'string' ||
    value.id.trim().length === 0 ||
    value.id.length > MAX_FINDING_ID_LENGTH ||
    typeof value.title !== 'string' ||
    value.title.trim().length === 0 ||
    value.title.length > MAX_FINDING_FIELD_LENGTH ||
    typeof value.severity !== 'string' ||
    !VALID_SEVERITIES.has(value.severity)
  ) {
    return false;
  }

  if (
    value.category !== undefined &&
    (typeof value.category !== 'string' || !VALID_CATEGORIES.has(value.category))
  ) {
    return false;
  }

  if (
    value.page !== undefined &&
    (typeof value.page !== 'number' || !Number.isInteger(value.page) || value.page < 1)
  ) {
    return false;
  }

  if (
    value.paragraph !== undefined &&
    (typeof value.paragraph !== 'number' || !Number.isInteger(value.paragraph) || value.paragraph < 1)
  ) {
    return false;
  }

  return (
    isBoundedOptionalString(value.articleRef, MAX_FINDING_FIELD_LENGTH) &&
    isBoundedOptionalString(value.exactQuote, MAX_FINDING_FIELD_LENGTH) &&
    isBoundedOptionalString(value.plainImpact, MAX_FINDING_FIELD_LENGTH) &&
    isBoundedOptionalString(value.financialExposure, MAX_FINDING_FIELD_LENGTH) &&
    isBoundedOptionalString(value.suggestedRedline, MAX_FINDING_FIELD_LENGTH)
  );
}

function isValidAuditReport(value: unknown): value is AuditReport {
  if (!isPlainRecord(value)) return false;
  if (
    typeof value.fileName !== 'string' ||
    value.fileName.trim().length === 0 ||
    value.fileName.length > MAX_FILE_NAME_LENGTH * 2 ||
    typeof value.contractType !== 'string' ||
    !VALID_CONTRACT_TYPES.has(value.contractType) ||
    typeof value.userRole !== 'string' ||
    !VALID_ROLES.has(value.userRole) ||
    !Array.isArray(value.findings) ||
    value.findings.length > MAX_REPORT_FINDINGS
  ) {
    return false;
  }

  if (
    value.riskScore !== undefined &&
    (typeof value.riskScore !== 'number' ||
      !Number.isFinite(value.riskScore) ||
      value.riskScore < 0 ||
      value.riskScore > 100)
  ) {
    return false;
  }

  if (
    value.paragraphs !== undefined &&
    (!Array.isArray(value.paragraphs) || value.paragraphs.length > MAX_REPORT_PARAGRAPHS)
  ) {
    return false;
  }

  return value.findings.every(isValidFindingItem);
}

/**
 * Validates and normalizes `POST /api/negotiate` request payloads.
 */
export function validateNegotiateRequest(
  input: unknown
): ValidationResult<NegotiationRequestInput> {
  if (!isPlainRecord(input)) {
    return fail(400, 'Request body must be a JSON object.');
  }

  const unexpectedKey = findUnexpectedKey(input, NEGOTIATE_ALLOWED_KEYS);
  if (unexpectedKey !== null) {
    return fail(400, `Unexpected field "${unexpectedKey}" in negotiate request.`);
  }

  if (!isValidAuditReport(input.report)) {
    return fail(400, 'A valid AuditReport payload is required.');
  }

  if (input.selectedFindingIds !== undefined && !Array.isArray(input.selectedFindingIds)) {
    return fail(400, 'selectedFindingIds must be an array of finding IDs.');
  }

  const rawIds = Array.isArray(input.selectedFindingIds) ? input.selectedFindingIds : [];
  if (rawIds.length > MAX_SELECTED_FINDING_IDS) {
    return fail(
      400,
      `selectedFindingIds exceeds maximum limit (${MAX_SELECTED_FINDING_IDS}).`
    );
  }

  const seenIds = new Set<string>();
  const selectedFindingIds: string[] = [];
  for (const item of rawIds) {
    if (typeof item !== 'string') {
      return fail(400, 'Each selectedFindingIds entry must be a string.');
    }
    const trimmed = item.trim();
    if (trimmed.length > MAX_FINDING_ID_LENGTH) {
      return fail(400, `Finding ID exceeds maximum length (${MAX_FINDING_ID_LENGTH}).`);
    }
    if (!trimmed || seenIds.has(trimmed)) continue;
    seenIds.add(trimmed);
    selectedFindingIds.push(trimmed);
  }

  let tone: NegotiationTone = 'diplomatic';
  if (input.tone !== undefined && input.tone !== null) {
    if (typeof input.tone !== 'string' || !VALID_TONES.has(input.tone)) {
      return fail(400, 'tone must be one of: diplomatic, firm, legal.');
    }
    tone = input.tone as NegotiationTone;
  }

  let lang: Lang = 'fr';
  if (input.lang !== undefined && input.lang !== null) {
    if (typeof input.lang !== 'string' || !VALID_LANGS.has(input.lang)) {
      return fail(400, 'lang must be one of: fr, en.');
    }
    lang = input.lang as Lang;
  }

  return {
    ok: true,
    data: {
      report: input.report,
      selectedFindingIds,
      tone,
      lang,
    },
  };
}

/**
 * Validates a parsed Groq audit response object strictly.
 */
export function validateGroqAuditResponse(
  input: unknown
): ValidationResult<ValidatedGroqAuditResponse> {
  if (!isPlainRecord(input)) {
    return fail(400, 'Groq response payload must be a JSON object.');
  }

  if (!Array.isArray(input.findings) || input.findings.length === 0) {
    return fail(400, 'Groq response must include a non-empty findings array.');
  }

  const findings: ValidatedGroqFinding[] = [];
  for (const item of input.findings.slice(0, MAX_GROQ_FINDINGS)) {
    if (!isPlainRecord(item)) continue;

    const title = cleanString(item.title);
    if (!title) continue;

    const rawCategory = typeof item.category === 'string' ? item.category.trim().toLowerCase() : '';
    const category: RiskCategory | undefined = VALID_CATEGORIES.has(rawCategory)
      ? (rawCategory as RiskCategory)
      : undefined;

    const isMissingClause = item.isMissingClause === true;

    findings.push({
      severity: normalizeRiskSeverity(item.severity),
      category,
      title,
      articleRef: cleanString(item.articleRef),
      page: parsePositiveInt(item.page, 1),
      paragraph: parsePositiveInt(item.paragraph, 1),
      exactQuote: isMissingClause ? '' : cleanString(item.exactQuote),
      plainImpact: cleanString(item.plainImpact),
      financialExposure: cleanString(item.financialExposure),
      suggestedRedline: cleanString(item.suggestedRedline),
      isMissingClause,
    });
  }

  if (findings.length === 0) {
    return fail(400, 'Groq response contained no valid findings with non-empty titles.');
  }

  const summaryPoints = Array.isArray(input.summaryPoints)
    ? input.summaryPoints
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim())
        .slice(0, MAX_SUMMARY_POINTS)
    : [];

  const financialHeadline = cleanString(input.financialHeadline);

  return {
    ok: true,
    data: {
      summaryPoints,
      financialHeadline,
      findings,
    },
  };
}

/**
 * Unwraps optional markdown JSON fences and validates Groq completion content.
 */
export function parseGroqJsonContent(
  rawContent: string
): ValidationResult<ValidatedGroqAuditResponse> {
  const cleaned = stripJsonCodeFence(rawContent);
  if (!cleaned) {
    return fail(400, 'Groq response content is empty.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned) as unknown;
  } catch {
    return fail(400, 'Groq response content is not valid JSON.');
  }

  return validateGroqAuditResponse(parsed);
}
