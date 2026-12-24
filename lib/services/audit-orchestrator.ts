/**
 * Modular contract audit orchestrator built around an AsyncGenerator<AuditStreamEvent>
 * pipeline for real-time SSE streaming as well as single-shot JSON analysis.
 */

import { randomUUID } from 'crypto';
import { splitIntoParagraphs, verifyCitation } from '../citation-verifier';
import { resolveFindingCategory, scoreContractRisk } from '../domain/risk-scorer';
import type {
  AnalyzeContractInput,
  AuditReport,
  AuditStreamEvent,
  ClauseParagraph,
  ContractRole,
  ContractType,
  Lang,
  RiskFinding,
  RiskSeverity,
} from '../domain/types';
import {
  requestGroqContractAudit,
  type GroqAuditOutcome,
  type GroqClientOptions,
  type GroqContractAuditParams,
} from '../infrastructure/groq-client';
import { redactPii } from '../pii-redactor';
import { PLAYBOOK_RULES, type PlaybookRule } from '../playbooks';
import { parseGroqJsonContent } from '../validation/schemas';

export type GroqAuditClient = (
  params: GroqContractAuditParams,
  options?: GroqClientOptions
) => Promise<GroqAuditOutcome>;

export interface AuditOrchestratorOptions {
  signal?: AbortSignal;
  groqClient?: GroqAuditClient;
  groqOptions?: Omit<GroqClientOptions, 'signal' | 'parseResponse'>;
  idGenerator?: () => string;
  now?: () => Date;
}

const SEVERITY_ORDER: Record<RiskSeverity, number> = {
  CRITICAL: 0,
  MEDIUM: 1,
  INFO: 2,
};

const CONTRACT_TYPE_KEYWORDS: Record<ContractType, RegExp[]> = {
  lease: [
    /\bbail\b/i,
    /\bbailleur\b/i,
    /\blocataire\b/i,
    /\bloyer\b/i,
    /d[ée]p[ôo]t\s+de\s+garantie/i,
    /[ée]tat\s+des\s+lieux/i,
    /loi\s+du\s+6\s+juillet\s+1989/i,
    /\blandlord\b/i,
    /\btenant\b/i,
    /\blease\b/i,
    /security\s+deposit/i,
  ],
  employment: [
    /contrat\s+de\s+travail/i,
    /\bcdi\b/i,
    /\bcdd\b/i,
    /\bsalari[ée]\b/i,
    /\bemployeur\b/i,
    /forfait[\s-]*jours/i,
    /convention\s+collective/i,
    /p[ée]riode\s+d['’]essai/i,
    /\bemployment\s+agreement\b/i,
    /\bemployee\b/i,
    /\bemployer\b/i,
    /\bsalary\b/i,
  ],
  nda: [
    /accord\s+de\s+confidentialit[ée]/i,
    /non[\s-]*disclosure\s+agreement/i,
    /\bnda\b/i,
    /informations?\s+confidentielles?/i,
    /partie\s+divulgatrice/i,
    /partie\s+r[ée]ceptrice/i,
    /disclosing\s+party/i,
    /receiving\s+party/i,
  ],
  freelance: [
    /prestataire/i,
    /prestation\s+de\s+services/i,
    /\btjm\b/i,
    /\blivrables?\b/i,
    /ma[îi]tre\s+d['’]ouvrage/i,
    /facture/i,
    /acompte/i,
    /\bcontractor\b/i,
    /\bfreelance\b/i,
    /master\s+services\s+agreement/i,
    /deliverables?/i,
  ],
};

function createAbortError(message = 'Audit stream was aborted.'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

export function detectContractType(text: string, role: ContractRole): ContractType {
  const scores: Record<ContractType, number> = {
    freelance: 0,
    lease: 0,
    employment: 0,
    nda: 0,
  };

  for (const type of Object.keys(CONTRACT_TYPE_KEYWORDS) as ContractType[]) {
    for (const pattern of CONTRACT_TYPE_KEYWORDS[type]) {
      if (pattern.test(text)) {
        scores[type] += 1;
      }
    }
  }

  // Apply gentle role prior when text signals are close or sparse
  if (role === 'tenant') scores.lease += 1.5;
  if (role === 'employee') scores.employment += 1.5;
  if (role === 'freelancer' || role === 'client') scores.freelance += 0.5;

  let bestType: ContractType = 'freelance';
  let bestScore = -1;
  for (const type of ['lease', 'employment', 'nda', 'freelance'] as ContractType[]) {
    if (scores[type] > bestScore) {
      bestScore = scores[type];
      bestType = type;
    }
  }

  return bestType;
}

function extractArticleRef(
  paragraph: ClauseParagraph,
  paragraphs: ClauseParagraph[],
  fallback: string
): string {
  const articleRegex =
    /(?:Article|Art\.|Clause|Section)\s+\d+(?:\.\d+)?(?:\s*[-–—:]\s*[^.;\n]{2,55})?/i;

  const directMatch = paragraph.text.match(articleRegex);
  if (directMatch) {
    return directMatch[0].trim();
  }

  const currentIdx = paragraphs.findIndex(
    (p) => p.page === paragraph.page && p.paragraph === paragraph.paragraph
  );
  for (let offset = 1; offset <= 2; offset += 1) {
    const prev = paragraphs[currentIdx - offset];
    if (!prev) break;
    const prevMatch = prev.text.match(articleRegex);
    if (prevMatch) {
      return prevMatch[0].trim();
    }
  }

  return fallback;
}

function extractBestQuoteFromParagraph(paragraphText: string, pattern: RegExp): string {
  const sentences = paragraphText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const sentence of sentences) {
    if (pattern.test(sentence)) {
      return sentence.length > 320 ? `${sentence.slice(0, 317).trim()}...` : sentence;
    }
  }

  const match = paragraphText.match(pattern);
  if (match && match.index !== undefined) {
    const start = Math.max(0, match.index - 45);
    const end = Math.min(paragraphText.length, match.index + match[0].length + 95);
    return paragraphText.slice(start, end).trim();
  }

  return paragraphText.length > 260 ? paragraphText.slice(0, 260).trim() : paragraphText.trim();
}

function sortFindings(findings: RiskFinding[]): RiskFinding[] {
  return [...findings].sort((a, b) => {
    const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (sevDiff !== 0) return sevDiff;
    if (a.page !== b.page) return a.page - b.page;
    return a.paragraph - b.paragraph;
  });
}

function buildExecutiveSummary(
  findings: RiskFinding[],
  contractType: ContractType,
  lang: Lang
): { summaryPoints: string[]; financialHeadline: string } {
  const criticalCount = findings.filter((f) => f.severity === 'CRITICAL').length;
  const mediumCount = findings.filter((f) => f.severity === 'MEDIUM').length;
  const missingCount = findings.filter((f) => f.isMissingClause).length;
  const verifiedCount = findings.filter((f) => f.verifiedQuote).length;

  const typeLabelFr: Record<ContractType, string> = {
    freelance: 'contrat de prestation / freelance',
    lease: 'bail d’habitation',
    employment: 'contrat de travail',
    nda: 'accord de confidentialité (NDA)',
  };

  const typeLabelEn: Record<ContractType, string> = {
    freelance: 'freelance / services agreement',
    lease: 'residential lease agreement',
    employment: 'employment contract',
    nda: 'non-disclosure agreement (NDA)',
  };

  if (findings.length === 0) {
    return {
      summaryPoints:
        lang === 'fr'
          ? [
              `Aucune clause critique ou déséquilibrée majeure n’a été détectée dans ce ${typeLabelFr[contractType]}.`,
              'Les principaux équilibres contractuels (responsabilité, propriété, résiliation) semblent conformes aux standards du marché.',
              'Vérifiez tout de même les montants, dates d’échéance et annexes avant signature définitive.',
            ]
          : [
              `No critical or severely imbalanced clauses were detected in this ${typeLabelEn[contractType]}.`,
              'Core contractual terms (liability, IP, termination) appear aligned with market standards.',
              'Still double-check commercial figures, deadlines, and exhibits prior to final signature.',
            ],
      financialHeadline:
        lang === 'fr'
          ? 'Exposition financière faible — aucune clause toxique détectée'
          : 'Low financial exposure — no high-risk clauses detected',
    };
  }

  const topCritical = findings.find((f) => f.severity === 'CRITICAL') ?? findings[0];

  const summaryPoints =
    lang === 'fr'
      ? [
          `${criticalCount} clause(s) critique(s) et ${mediumCount} point(s) de vigilance identifiés sur ce ${typeLabelFr[contractType]}.`,
          `Risque prioritaire : ${topCritical.title} (${topCritical.articleRef}).`,
          missingCount > 0
            ? `${missingCount} clause(s) protectrice(s) manquante(s) détectée(s) ; ${verifiedCount} citation(s) vérifiée(s) au mot près dans le document.`
            : `${verifiedCount} citation(s) vérifiée(s) au mot près dans le texte source avec contre-propositions prêtes à négocier.`,
        ]
      : [
          `${criticalCount} critical clause(s) and ${mediumCount} medium risk point(s) flagged in this ${typeLabelEn[contractType]}.`,
          `Top priority risk: ${topCritical.title} (${topCritical.articleRef}).`,
          missingCount > 0
            ? `${missingCount} missing protective clause(s) identified; ${verifiedCount} verbatim quote(s) verified against source text.`
            : `${verifiedCount} verbatim quote(s) verified against the source text with ready-to-send redlines.`,
        ];

  const financialHeadline =
    criticalCount >= 2
      ? lang === 'fr'
        ? `Risque financier élevé — ${topCritical.financialExposure}`
        : `High financial exposure — ${topCritical.financialExposure}`
      : topCritical.financialExposure;

  return { summaryPoints, financialHeadline };
}

function runDeterministicAnalysis(params: {
  workingText: string;
  paragraphs: ClauseParagraph[];
  contractType: ContractType;
  role: ContractRole;
  lang: Lang;
}): RiskFinding[] {
  const { workingText, paragraphs, contractType, role, lang } = params;
  const findings: RiskFinding[] = [];
  const matchedRuleIds = new Set<string>();

  const applicableRules: PlaybookRule[] = PLAYBOOK_RULES.filter((rule) => {
    if (!rule.contractTypes.includes(contractType)) {
      return false;
    }
    if (rule.roles && rule.roles.length > 0 && !rule.roles.includes(role)) {
      return false;
    }
    return true;
  });

  for (const rule of applicableRules) {
    if (rule.isMissingClause) continue;

    let matched = false;
    for (const para of paragraphs) {
      if (matched) break;
      for (const pattern of rule.patterns) {
        if (pattern.test(para.text)) {
          const candidateQuote = extractBestQuoteFromParagraph(para.text, pattern);
          const verification = verifyCitation(candidateQuote, paragraphs, para.page, para.paragraph);
          const articleRef = extractArticleRef(para, paragraphs, rule.articleRefHint[lang]);

          findings.push({
            id: `${rule.id}-${findings.length + 1}`,
            severity: rule.severity,
            category: rule.category,
            title: rule.title[lang],
            articleRef,
            page: verification.page,
            paragraph: verification.paragraph,
            exactQuote: verification.exactQuote,
            verifiedQuote: verification.verified,
            plainImpact: rule.plainImpact[lang],
            financialExposure: rule.financialExposure[lang],
            suggestedRedline: rule.suggestedRedline[lang],
            isMissingClause: false,
          });

          matchedRuleIds.add(rule.id);
          matched = true;
          break;
        }
      }
    }

    if (!matched) {
      for (const pattern of rule.patterns) {
        const fullMatch = workingText.match(pattern);
        if (fullMatch) {
          const snippet = fullMatch[0].replace(/\s+/g, ' ').trim();
          const verification = verifyCitation(snippet, paragraphs);
          const matchedPara =
            paragraphs.find(
              (p) => p.page === verification.page && p.paragraph === verification.paragraph
            ) ?? paragraphs[0];

          findings.push({
            id: `${rule.id}-${findings.length + 1}`,
            severity: rule.severity,
            category: rule.category,
            title: rule.title[lang],
            articleRef: matchedPara
              ? extractArticleRef(matchedPara, paragraphs, rule.articleRefHint[lang])
              : rule.articleRefHint[lang],
            page: verification.page,
            paragraph: verification.paragraph,
            exactQuote: verification.exactQuote,
            verifiedQuote: verification.verified,
            plainImpact: rule.plainImpact[lang],
            financialExposure: rule.financialExposure[lang],
            suggestedRedline: rule.suggestedRedline[lang],
            isMissingClause: false,
          });
          matchedRuleIds.add(rule.id);
          break;
        }
      }
    }
  }

  for (const rule of applicableRules) {
    if (!rule.isMissingClause || matchedRuleIds.has(rule.id)) continue;
    const absencePatterns = rule.absencePatterns ?? [];
    const clausePresent = absencePatterns.some((pattern) => pattern.test(workingText));

    if (!clausePresent) {
      findings.push({
        id: `${rule.id}-${findings.length + 1}`,
        severity: rule.severity,
        category: rule.category,
        title: rule.title[lang],
        articleRef: rule.articleRefHint[lang],
        page: 1,
        paragraph: 1,
        exactQuote: '',
        verifiedQuote: false,
        plainImpact: rule.plainImpact[lang],
        financialExposure: rule.financialExposure[lang],
        suggestedRedline: rule.suggestedRedline[lang],
        isMissingClause: true,
      });
      matchedRuleIds.add(rule.id);
    }
  }

  return sortFindings(findings);
}

async function tryGroqAnalysis(params: {
  paragraphs: ClauseParagraph[];
  contractType: ContractType;
  role: ContractRole;
  lang: Lang;
  options: AuditOrchestratorOptions;
}): Promise<{
  findings: RiskFinding[];
  summaryPoints: string[];
  financialHeadline: string;
} | null> {
  const client = params.options.groqClient ?? requestGroqContractAudit;
  const outcome = await client(
    {
      paragraphs: params.paragraphs,
      contractType: params.contractType,
      role: params.role,
      lang: params.lang,
    },
    {
      ...params.options.groqOptions,
      signal: params.options.signal,
      parseResponse: parseGroqJsonContent,
    }
  );

  assertNotAborted(params.options.signal);

  if (outcome.status !== 'ok') {
    return null;
  }

  const parsed = outcome.data;
  const verifiedFindings: RiskFinding[] = parsed.findings.map((item, idx) => {
    const isMissing = item.isMissingClause || !item.exactQuote;

    if (isMissing) {
      const articleRef =
        item.articleRef || (params.lang === 'fr' ? 'Clause manquante' : 'Missing Clause');

      return {
        id: `ai-finding-${idx + 1}`,
        severity: item.severity,
        category: resolveFindingCategory({
          category: item.category,
          title: item.title,
          articleRef,
          plainImpact: item.plainImpact,
        }),
        title: item.title,
        articleRef,
        page: item.page,
        paragraph: item.paragraph,
        exactQuote: '',
        verifiedQuote: false,
        plainImpact: item.plainImpact,
        financialExposure: item.financialExposure,
        suggestedRedline: item.suggestedRedline,
        isMissingClause: true,
      };
    }

    const verification = verifyCitation(
      item.exactQuote,
      params.paragraphs,
      item.page,
      item.paragraph
    );

    const articleRef = item.articleRef || `P${verification.page}:§${verification.paragraph}`;

    return {
      id: `ai-finding-${idx + 1}`,
      severity: item.severity,
      category: resolveFindingCategory({
        category: item.category,
        title: item.title,
        articleRef,
        plainImpact: item.plainImpact,
      }),
      title: item.title,
      articleRef,
      page: verification.page,
      paragraph: verification.paragraph,
      exactQuote: verification.exactQuote,
      verifiedQuote: verification.verified,
      plainImpact: item.plainImpact,
      financialExposure: item.financialExposure,
      suggestedRedline: item.suggestedRedline,
      isMissingClause: false,
    };
  });

  if (verifiedFindings.length === 0) {
    return null;
  }

  const sortedFindings = sortFindings(verifiedFindings);
  const fallbackSummary = buildExecutiveSummary(sortedFindings, params.contractType, params.lang);

  return {
    findings: sortedFindings,
    summaryPoints:
      parsed.summaryPoints.length > 0 ? parsed.summaryPoints : fallbackSummary.summaryPoints,
    financialHeadline: parsed.financialHeadline || fallbackSummary.financialHeadline,
  };
}

/**
 * Streams a contract audit step-by-step via AsyncGenerator<AuditStreamEvent>:
 * 1. pii_redacted
 * 2. segmented
 * 3. finding_detected (1 event per detected clause)
 * 4. citations_verified
 * 5. report_ready
 */
export async function* streamContractAudit(
  params: AnalyzeContractInput,
  options: AuditOrchestratorOptions = {}
): AsyncGenerator<AuditStreamEvent, AuditReport, void> {
  const now = options.now ?? (() => new Date());
  const nextId = options.idGenerator ?? randomUUID;
  const stamp = () => now().toISOString();

  assertNotAborted(options.signal);

  const redaction = params.redactPii
    ? redactPii(params.text)
    : { redactedText: params.text, count: 0, tokens: {} };

  yield {
    type: 'pii_redacted',
    redactedCount: redaction.count,
    redactPii: params.redactPii,
    zeroRetention: params.zeroRetention,
    timestamp: stamp(),
  };

  assertNotAborted(options.signal);

  const workingText = redaction.redactedText;
  const paragraphs = splitIntoParagraphs(workingText);
  const contractType = params.contractType ?? detectContractType(workingText, params.role);
  const pageCount = paragraphs.reduce(
    (max, paragraph) => Math.max(max, paragraph.page),
    paragraphs.length > 0 ? 1 : 0
  );

  yield {
    type: 'segmented',
    contractType,
    paragraphCount: paragraphs.length,
    pageCount,
    timestamp: stamp(),
  };

  assertNotAborted(options.signal);

  const aiResult = await tryGroqAnalysis({
    paragraphs,
    contractType,
    role: params.role,
    lang: params.lang,
    options,
  });

  assertNotAborted(options.signal);

  const mode: 'ai' | 'deterministic' = aiResult ? 'ai' : 'deterministic';
  const findings = aiResult
    ? aiResult.findings
    : runDeterministicAnalysis({
        workingText,
        paragraphs,
        contractType,
        role: params.role,
        lang: params.lang,
      });

  for (let index = 0; index < findings.length; index += 1) {
    assertNotAborted(options.signal);
    yield {
      type: 'finding_detected',
      finding: findings[index],
      index,
      source: mode,
      timestamp: stamp(),
    };
  }

  assertNotAborted(options.signal);

  const riskBreakdown = scoreContractRisk(findings);
  const verifiedCount = findings.filter((f) => f.verifiedQuote).length;
  const missingClauseCount = findings.filter((f) => f.isMissingClause).length;

  yield {
    type: 'citations_verified',
    totalFindings: findings.length,
    verifiedCount,
    missingClauseCount,
    mode,
    riskScore: riskBreakdown.overallScore,
    timestamp: stamp(),
  };

  assertNotAborted(options.signal);

  const summary = aiResult
    ? {
        summaryPoints: aiResult.summaryPoints,
        financialHeadline: aiResult.financialHeadline,
      }
    : buildExecutiveSummary(findings, contractType, params.lang);

  const report: AuditReport = {
    id: nextId(),
    fileName: params.fileName,
    contractType,
    userRole: params.role,
    riskScore: riskBreakdown.overallScore,
    riskBreakdown,
    summaryPoints: summary.summaryPoints,
    financialHeadline: summary.financialHeadline,
    paragraphs,
    findings,
    zeroRetention: params.zeroRetention,
    piiRedactedCount: redaction.count,
    analyzedAt: stamp(),
    mode,
  };

  yield {
    type: 'report_ready',
    report,
    timestamp: stamp(),
  };

  return report;
}

/**
 * Consumes `streamContractAudit` to return the completed AuditReport for non-streaming endpoints.
 */
export async function analyzeContract(
  params: AnalyzeContractInput,
  options: AuditOrchestratorOptions = {}
): Promise<AuditReport> {
  const iterator = streamContractAudit(params, options);
  let report: AuditReport | undefined;

  for await (const event of iterator) {
    if (event.type === 'report_ready') {
      report = event.report;
    }
  }

  if (!report) {
    throw new Error('Audit orchestrator terminated before producing a report.');
  }

  return report;
}
