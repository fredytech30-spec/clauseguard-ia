/**
 * Modular contract audit orchestrator built around an AsyncGenerator<AuditStreamEvent>
 * pipeline for real-time SSE streaming as well as single-shot JSON analysis.
 */

import { randomUUID } from 'crypto';
import { splitIntoParagraphs, verifyCitation } from '../citation-verifier';
import {
  DEFAULT_PLAYBOOK_POLICY,
  buildCustomizedIpRedline,
  buildCustomizedLiabilityRedline,
  buildCustomizedPaymentRedline,
  extractLiabilityCapMonthsFromText,
  extractPaymentDaysFromText,
  normalizePlaybookPolicy,
} from '../domain/playbook-policy';
import { resolveFindingCategory, scoreContractRisk } from '../domain/risk-scorer';
import type {
  AnalyzeContractInput,
  AuditReport,
  AuditStreamEvent,
  ClauseParagraph,
  ContractRole,
  ContractType,
  CustomPlaybookPolicy,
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
    /confidential\s+information/i,
    /partie\s+divulgatrice/i,
    /partie\s+r[ée]ceptrice/i,
    /disclosing\s+party/i,
    /receiving\s+party/i,
    /clause\s+(?:de\s+)?r[ée]sidus/i,
    /unaided\s+memory/i,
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
    /\bsaas\b/i,
    /abonnement\s+logiciel|software\s+subscription/i,
    /\bsla\b|r[ée]versibilit[ée]|reversibility/i,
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

const PAYMENT_CONTEXT_RE =
  /(paiement|facture|r[èe]glement|payable|échéance|payment|invoice|net[\s-]*\d+)/i;
const LIABILITY_CONTEXT_RE =
  /(responsabilit[ée]|plafond|plafonn[ée]e?|indemnisation|dommages|liability|capped|limit(?:ed)?)/i;
const BACKGROUND_IP_CAPTURE_RE =
  /(outils?\s+pr[ée]existants?|savoir-faire\s+ant[ée]rieur|briques?\s+g[ée]n[ée]riques?|background\s+ip|pre-existing\s+tools?)[\s\S]{0,80}(c[ée]d[ée]s?|appartien|transf[ée]r[ée]s?|assigned|transferred)/i;
const DEPOSIT_PRESENT_RE = /(\bacompte\b|\bdeposit\b|\bretainer\b|\bprovision\b)/i;

function customizeRuleFinding(
  rule: PlaybookRule,
  baseFinding: RiskFinding,
  policy: CustomPlaybookPolicy,
  lang: Lang
): RiskFinding {
  if (rule.id === 'freelance-unlimited-liability') {
    return {
      ...baseFinding,
      severity: policy.liability.violationSeverity,
      suggestedRedline: buildCustomizedLiabilityRedline(policy, lang),
    };
  }

  if (rule.id === 'freelance-ip-before-payment') {
    const regardlessOfPayment =
      /(ind[ée]pendamment\s+du\s+paiement|avant\s+paiement|sans\s+attendre\s+le\s+r[èe]glement|regardless\s+of\s+payment|prior\s+to\s+payment)/i.test(
        baseFinding.exactQuote
      );
    return {
      ...baseFinding,
      severity:
        policy.ip.assignmentTiming === 'upon_delivery' && !regardlessOfPayment
          ? 'MEDIUM'
          : baseFinding.severity,
      suggestedRedline: buildCustomizedIpRedline(policy, lang),
    };
  }

  if (rule.id === 'employment-side-project-ip' && !policy.ip.protectPersonalProjects) {
    return {
      ...baseFinding,
      severity: 'INFO',
    };
  }

  return baseFinding;
}

function evaluateDynamicPaymentFindings(params: {
  paragraphs: ClauseParagraph[];
  workingText: string;
  contractType: ContractType;
  role: ContractRole;
  lang: Lang;
  policy: CustomPlaybookPolicy;
  hasCustomPolicy: boolean;
  startIndex: number;
}): RiskFinding[] {
  const { paragraphs, workingText, contractType, role, lang, policy, hasCustomPolicy, startIndex } =
    params;
  if (contractType !== 'freelance') return [];

  const dynamicFindings: RiskFinding[] = [];
  const maxDays = policy.payment.maxPaymentDays;

  for (const para of paragraphs) {
    if (!PAYMENT_CONTEXT_RE.test(para.text)) continue;
    const detectedDays = extractPaymentDaysFromText(para.text);
    if (detectedDays !== null && detectedDays > maxDays) {
      const candidateQuote = extractBestQuoteFromParagraph(
        para.text,
        /(net[\s-]*\d+|\d{1,3}\s*jours|\d{1,3}\s*days|soixante\s+jours|quatre-vingt-dix\s+jours|quarante-cinq\s+jours|trente\s+jours)/i
      );
      const verification = verifyCitation(candidateQuote, paragraphs, para.page, para.paragraph);
      const articleRef = extractArticleRef(
        para,
        paragraphs,
        lang === 'fr' ? 'Conditions financières & Paiement' : 'Fees & Payment Terms'
      );

      dynamicFindings.push({
        id: `freelance-net-60-90-payment-${startIndex + dynamicFindings.length + 1}`,
        severity: detectedDays >= 60 || detectedDays - maxDays >= 30 ? 'CRITICAL' : 'MEDIUM',
        category: 'payment',
        title:
          lang === 'fr'
            ? `Délai de paiement supérieur au Playbook (${detectedDays} j > ${maxDays} j max)`
            : `Payment term exceeds Playbook policy (Net-${detectedDays} > Net-${maxDays} max)`,
        articleRef,
        page: verification.page,
        paragraph: verification.paragraph,
        exactQuote: verification.exactQuote,
        verifiedQuote: verification.verified,
        plainImpact:
          lang === 'fr'
            ? `Ce contrat prévoit un règlement à ${detectedDays} jours alors que votre Playbook Studio fixe un plafond à ${maxDays} jours. Vous financez le BFR du client pendant ${detectedDays - maxDays} jours supplémentaires.`
            : `This contract sets payment at ${detectedDays} days while your Playbook Studio policy caps terms at ${maxDays} days, extending your working-capital exposure by ${detectedDays - maxDays} days.`,
        financialExposure:
          lang === 'fr'
            ? `Tension de trésorerie (+${detectedDays - maxDays} jours au-delà de votre seuil)`
            : `Cash-flow strain (+${detectedDays - maxDays} days above your threshold)`,
        suggestedRedline: buildCustomizedPaymentRedline(policy, lang),
        isMissingClause: false,
      });
      break;
    }
  }

  if (
    hasCustomPolicy &&
    role === 'freelancer' &&
    policy.payment.requireDepositPct > 0 &&
    !DEPOSIT_PRESENT_RE.test(workingText)
  ) {
    dynamicFindings.push({
      id: `policy-missing-deposit-${startIndex + dynamicFindings.length + 1}`,
      severity: 'INFO',
      category: 'payment',
      title:
        lang === 'fr'
          ? `Clause manquante : Acompte initial (${policy.payment.requireDepositPct} % selon votre Playbook)`
          : `Missing Clause: Upfront Deposit (${policy.payment.requireDepositPct}% per Playbook)`,
      articleRef:
        lang === 'fr'
          ? 'Clause absente — Conditions financières'
          : 'Missing Clause — Payment Schedule',
      page: 1,
      paragraph: 1,
      exactQuote: '',
      verifiedQuote: false,
      plainImpact:
        lang === 'fr'
          ? `Aucune clause d’acompte n’apparaît dans le contrat, alors que votre Playbook Studio exige un acompte de ${policy.payment.requireDepositPct} % à la signature pour sécuriser votre démarrage.`
          : `No upfront deposit clause was detected, whereas your Playbook Studio policy requires a ${policy.payment.requireDepositPct}% deposit upon signature.`,
      financialExposure:
        lang === 'fr'
          ? `${policy.payment.requireDepositPct} % de la valeur du contrat non sécurisée au lancement`
          : `${policy.payment.requireDepositPct}% of contract value unsecured at kickoff`,
      suggestedRedline: buildCustomizedPaymentRedline(policy, lang),
      isMissingClause: true,
    });
  }

  return dynamicFindings;
}

function evaluateDynamicPolicyFindings(params: {
  paragraphs: ClauseParagraph[];
  contractType: ContractType;
  lang: Lang;
  policy: CustomPlaybookPolicy;
  matchedRuleIds: ReadonlySet<string>;
  startIndex: number;
}): RiskFinding[] {
  const { paragraphs, contractType, lang, policy, matchedRuleIds, startIndex } = params;
  const extra: RiskFinding[] = [];

  if (
    (contractType === 'freelance' || contractType === 'nda') &&
    !matchedRuleIds.has('freelance-unlimited-liability')
  ) {
    for (const para of paragraphs) {
      if (!LIABILITY_CONTEXT_RE.test(para.text)) continue;
      const capMonths = extractLiabilityCapMonthsFromText(para.text);
      if (capMonths !== null && capMonths > policy.liability.maxCapMonths) {
        const verification = verifyCitation(
          extractBestQuoteFromParagraph(para.text, /(\d{1,2}\s*(?:mois|months))/i),
          paragraphs,
          para.page,
          para.paragraph
        );
        extra.push({
          id: `policy-liability-cap-exceeded-${startIndex + extra.length + 1}`,
          severity: policy.liability.violationSeverity,
          category: 'liability',
          title:
            lang === 'fr'
              ? `Plafond de responsabilité supérieur au Playbook (${capMonths} mois > ${policy.liability.maxCapMonths} mois)`
              : `Liability cap exceeds Playbook policy (${capMonths} mo > ${policy.liability.maxCapMonths} mo)`,
          articleRef: extractArticleRef(
            para,
            paragraphs,
            lang === 'fr' ? 'Responsabilité & Plafond' : 'Liability Cap'
          ),
          page: verification.page,
          paragraph: verification.paragraph,
          exactQuote: verification.exactQuote,
          verifiedQuote: verification.verified,
          plainImpact:
            lang === 'fr'
              ? `Le contrat plafonne la responsabilité à ${capMonths} mois d’honoraires alors que votre Playbook Studio impose un plafond maximal de ${policy.liability.maxCapMonths} mois.`
              : `The contract caps liability at ${capMonths} months of fees while your Playbook Studio policy caps exposure at ${policy.liability.maxCapMonths} months.`,
          financialExposure:
            lang === 'fr'
              ? `Exposition multipliée par ${(capMonths / policy.liability.maxCapMonths).toFixed(1)}× par rapport à votre seuil`
              : `${(capMonths / policy.liability.maxCapMonths).toFixed(1)}× exposure above your policy threshold`,
          suggestedRedline: buildCustomizedLiabilityRedline(policy, lang),
          isMissingClause: false,
        });
        break;
      }
    }
  }

  if (
    policy.ip.protectBackgroundIp &&
    (contractType === 'freelance' || contractType === 'nda')
  ) {
    for (const para of paragraphs) {
      if (BACKGROUND_IP_CAPTURE_RE.test(para.text)) {
        const verification = verifyCitation(
          extractBestQuoteFromParagraph(para.text, BACKGROUND_IP_CAPTURE_RE),
          paragraphs,
          para.page,
          para.paragraph
        );
        extra.push({
          id: `policy-background-ip-capture-${startIndex + extra.length + 1}`,
          severity: 'CRITICAL',
          category: 'ip',
          title:
            lang === 'fr'
              ? 'Capture des outils préexistants (Background IP) interdite par votre Playbook'
              : 'Pre-existing Background IP capture violates Playbook policy',
          articleRef: extractArticleRef(
            para,
            paragraphs,
            lang === 'fr' ? 'Propriété intellectuelle' : 'Intellectual Property'
          ),
          page: verification.page,
          paragraph: verification.paragraph,
          exactQuote: verification.exactQuote,
          verifiedQuote: verification.verified,
          plainImpact:
            lang === 'fr'
              ? 'La clause étend la cession à vos outils, bibliothèques ou savoir-faire préexistants, en violation de la protection Background IP activée dans votre Playbook Studio.'
              : 'The clause transfers pre-existing tools, libraries, or methodologies, violating the Background IP protection enabled in your Playbook Studio.',
          financialExposure:
            lang === 'fr'
              ? 'Perte de réutilisation de votre socle technique sur vos futurs clients'
              : 'Loss of reuse rights over your proprietary toolkit on future projects',
          suggestedRedline: buildCustomizedIpRedline(policy, lang),
          isMissingClause: false,
        });
        break;
      }
    }
  }

  return extra;
}

function runDeterministicAnalysis(params: {
  workingText: string;
  paragraphs: ClauseParagraph[];
  contractType: ContractType;
  role: ContractRole;
  lang: Lang;
  playbookPolicy: CustomPlaybookPolicy;
  hasCustomPolicy: boolean;
}): RiskFinding[] {
  const {
    workingText,
    paragraphs,
    contractType,
    role,
    lang,
    playbookPolicy,
    hasCustomPolicy,
  } = params;
  const findings: RiskFinding[] = [];
  const matchedRuleIds = new Set<string>();

  const applicableRules: PlaybookRule[] = PLAYBOOK_RULES.filter((rule) => {
    if (rule.id === 'freelance-net-60-90-payment') {
      return false; // Evaluated dynamically against playbookPolicy.payment.maxPaymentDays
    }
    if (!rule.contractTypes.includes(contractType)) {
      return false;
    }
    if (rule.roles && rule.roles.length > 0 && !rule.roles.includes(role)) {
      return false;
    }
    if (
      rule.requiredContextPatterns &&
      rule.requiredContextPatterns.length > 0 &&
      !rule.requiredContextPatterns.some((pattern) => pattern.test(workingText))
    ) {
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

          const finding = customizeRuleFinding(
            rule,
            {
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
            },
            playbookPolicy,
            lang
          );
          findings.push(finding);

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

          const finding = customizeRuleFinding(
            rule,
            {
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
            },
            playbookPolicy,
            lang
          );
          findings.push(finding);
          matchedRuleIds.add(rule.id);
          break;
        }
      }
    }
  }

  for (const rule of applicableRules) {
    if (!rule.isMissingClause || matchedRuleIds.has(rule.id)) continue;
    if (
      rule.requiredContextPatterns &&
      rule.requiredContextPatterns.length > 0 &&
      !rule.requiredContextPatterns.some((pattern) => pattern.test(workingText))
    ) {
      continue;
    }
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

  findings.push(
    ...evaluateDynamicPaymentFindings({
      paragraphs,
      workingText,
      contractType,
      role,
      lang,
      policy: playbookPolicy,
      hasCustomPolicy,
      startIndex: findings.length,
    }),
    ...evaluateDynamicPolicyFindings({
      paragraphs,
      contractType,
      lang,
      policy: playbookPolicy,
      matchedRuleIds,
      startIndex: findings.length + 2,
    })
  );

  return sortFindings(findings);
}

async function tryGroqAnalysis(params: {
  paragraphs: ClauseParagraph[];
  contractType: ContractType;
  role: ContractRole;
  lang: Lang;
  playbookPolicy?: CustomPlaybookPolicy;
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
      playbookPolicy: params.playbookPolicy,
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

  const hasCustomPolicy = params.playbookPolicy !== undefined;
  const effectivePolicy = params.playbookPolicy
    ? normalizePlaybookPolicy(params.playbookPolicy)
    : DEFAULT_PLAYBOOK_POLICY;

  const aiResult = await tryGroqAnalysis({
    paragraphs,
    contractType,
    role: params.role,
    lang: params.lang,
    playbookPolicy: hasCustomPolicy ? effectivePolicy : undefined,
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
        playbookPolicy: effectivePolicy,
        hasCustomPolicy,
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
    appliedPolicy: effectivePolicy,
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
