import { randomUUID } from 'crypto';
import { splitIntoParagraphs, verifyCitation } from './citation-verifier';
import { resolveFindingCategory, scoreContractRisk } from './domain/risk-scorer';
import { requestGroqContractAudit } from './infrastructure/groq-client';
import { redactPii } from './pii-redactor';
import { PLAYBOOK_RULES, type PlaybookRule } from './playbooks';
import { parseGroqJsonContent } from './validation/schemas';
import type {
  AuditReport,
  ClauseParagraph,
  ContractRole,
  ContractType,
  Lang,
  NegotiationEmail,
  NegotiationTone,
  RiskFinding,
  RiskSeverity,
} from './types';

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
  const articleRegex = /(?:Article|Art\.|Clause|Section)\s+\d+(?:\.\d+)?(?:\s*[-–—:]\s*[^.;\n]{2,55})?/i;

  const directMatch = paragraph.text.match(articleRegex);
  if (directMatch) {
    return directMatch[0].trim();
  }

  // Look up to 2 paragraphs earlier for a section heading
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
    const slice = paragraphText.slice(start, end).trim();
    return slice;
  }

  return paragraphText.length > 260 ? paragraphText.slice(0, 260).trim() : paragraphText.trim();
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

  // Evaluate active pattern rules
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

    // Cross-paragraph fallback in case a clause spans two adjacent paragraphs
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

  // Evaluate missing-clause rules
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

  findings.sort((a, b) => {
    const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (sevDiff !== 0) return sevDiff;
    if (a.page !== b.page) return a.page - b.page;
    return a.paragraph - b.paragraph;
  });

  return findings;
}

async function tryGroqAnalysis(params: {
  paragraphs: ClauseParagraph[];
  contractType: ContractType;
  role: ContractRole;
  lang: Lang;
}): Promise<{
  findings: RiskFinding[];
  summaryPoints: string[];
  financialHeadline: string;
} | null> {
  const outcome = await requestGroqContractAudit(
    {
      paragraphs: params.paragraphs,
      contractType: params.contractType,
      role: params.role,
      lang: params.lang,
    },
    {
      parseResponse: parseGroqJsonContent,
    }
  );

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

  verifiedFindings.sort((a, b) => {
    const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (sevDiff !== 0) return sevDiff;
    if (a.page !== b.page) return a.page - b.page;
    return a.paragraph - b.paragraph;
  });

  const fallbackSummary = buildExecutiveSummary(verifiedFindings, params.contractType, params.lang);
  const summaryPoints =
    parsed.summaryPoints.length > 0 ? parsed.summaryPoints : fallbackSummary.summaryPoints;

  const financialHeadline = parsed.financialHeadline || fallbackSummary.financialHeadline;

  return {
    findings: verifiedFindings,
    summaryPoints,
    financialHeadline,
  };
}

export async function analyzeContract(params: {
  text: string;
  fileName: string;
  role: ContractRole;
  contractType?: ContractType;
  zeroRetention: boolean;
  redactPii: boolean;
  lang: Lang;
}): Promise<AuditReport> {
  const redaction = params.redactPii
    ? redactPii(params.text)
    : { redactedText: params.text, count: 0, tokens: {} };

  const workingText = redaction.redactedText;
  const paragraphs = splitIntoParagraphs(workingText);
  const contractType = params.contractType ?? detectContractType(workingText, params.role);

  const aiResult = await tryGroqAnalysis({
    paragraphs,
    contractType,
    role: params.role,
    lang: params.lang,
  });

  if (aiResult) {
    const riskBreakdown = scoreContractRisk(aiResult.findings);
    return {
      id: randomUUID(),
      fileName: params.fileName,
      contractType,
      userRole: params.role,
      riskScore: riskBreakdown.overallScore,
      riskBreakdown,
      summaryPoints: aiResult.summaryPoints,
      financialHeadline: aiResult.financialHeadline,
      paragraphs,
      findings: aiResult.findings,
      zeroRetention: params.zeroRetention,
      piiRedactedCount: redaction.count,
      analyzedAt: new Date().toISOString(),
      mode: 'ai',
    };
  }

  const deterministicFindings = runDeterministicAnalysis({
    workingText,
    paragraphs,
    contractType,
    role: params.role,
    lang: params.lang,
  });

  const riskBreakdown = scoreContractRisk(deterministicFindings);

  const { summaryPoints, financialHeadline } = buildExecutiveSummary(
    deterministicFindings,
    contractType,
    params.lang
  );

  return {
    id: randomUUID(),
    fileName: params.fileName,
    contractType,
    userRole: params.role,
    riskScore: riskBreakdown.overallScore,
    riskBreakdown,
    summaryPoints,
    financialHeadline,
    paragraphs,
    findings: deterministicFindings,
    zeroRetention: params.zeroRetention,
    piiRedactedCount: redaction.count,
    analyzedAt: new Date().toISOString(),
    mode: 'deterministic',
  };
}

export function generateNegotiationEmail(params: {
  report: AuditReport;
  selectedFindingIds: string[];
  tone: NegotiationTone;
  lang: Lang;
}): NegotiationEmail {
  const { report, selectedFindingIds, tone, lang } = params;

  const selectedSet = new Set(selectedFindingIds);
  let selectedFindings = report.findings.filter((f) => selectedSet.has(f.id));

  if (selectedFindings.length === 0) {
    const criticals = report.findings.filter((f) => f.severity === 'CRITICAL');
    selectedFindings = criticals.length > 0 ? criticals : report.findings.slice(0, 3);
  }

  const cleanDocName = report.fileName.replace(/\.[^.]+$/, '');

  if (lang === 'fr') {
    const subjects: Record<NegotiationTone, string> = {
      diplomatic: `Retours et ajustements proposés — ${cleanDocName}`,
      firm: `Points de révision requis avant signature — ${cleanDocName}`,
      legal: `Observations juridiques et propositions de rédaction — ${cleanDocName}`,
    };

    const openings: Record<NegotiationTone, string> = {
      diplomatic: `Bonjour,\n\nJe vous remercie pour la transmission du projet de contrat (${report.fileName}). Nous sommes enthousiastes à l’idée de finaliser notre collaboration dans les meilleures conditions.\n\nAprès relecture attentive, voici ${selectedFindings.length} ajustement(s) mineur(s) permettant d’équilibrer nos engagements respectifs avant signature :`,
      firm: `Bonjour,\n\nNous avons procédé à l’examen détaillé du document « ${report.fileName} ». En l’état, ${selectedFindings.length} point(s) présentent un déséquilibre contractuel important que nous ne pouvons pas valider sans amendement préalable.\n\nNous vous demandons d’intégrer les modifications suivantes avant signature :`,
      legal: `Madame, Monsieur,\n\nDans le cadre de l’audit juridique du projet « ${report.fileName} », nous attirons votre attention sur ${selectedFindings.length} stipulation(s) nécessitant une mise en conformité rédactionnelle et un rééquilibrage des obligations réciproques :\n`,
    };

    const bulletLines = selectedFindings.map((finding, idx) => {
      const ref = finding.isMissingClause
        ? `${finding.articleRef} (clause à insérer)`
        : `${finding.articleRef} [P${finding.page}:§${finding.paragraph}]`;

      if (tone === 'legal') {
        return `${idx + 1}. ${ref} — ${finding.title}\n   • Observation : ${finding.plainImpact}\n   • Rédaction proposée : « ${finding.suggestedRedline} »`;
      }
      if (tone === 'firm') {
        return `${idx + 1}. ${ref} — ${finding.title}\n   • Modification demandée : « ${finding.suggestedRedline} »`;
      }
      return `${idx + 1}. ${ref} — ${finding.title}\n   • Proposition de formulation : « ${finding.suggestedRedline} »`;
    });

    const closings: Record<NegotiationTone, string> = {
      diplomatic: `Je reste naturellement à votre disposition pour en échanger brièvement par téléphone si utile. Dès intégration de ces points, nous pourrons procéder à la signature dans la foulée.\n\nBien cordialement,`,
      firm: `Merci de bien vouloir nous transmettre une version amendée intégrant ces ajustements afin que nous puissions finaliser la signature rapidement.\n\nCordialement,`,
      legal: `Nous vous remercions de bien vouloir nous retourner le projet amendé en suivi des modifications afin de permettre une validation définitive.\n\nVeuillez agréer, Madame, Monsieur, l’expression de nos salutations distinguées.`,
    };

    return {
      subject: subjects[tone],
      body: `${openings[tone]}\n\n${bulletLines.join('\n\n')}\n\n${closings[tone]}`,
      tone,
    };
  }

  // English version
  const subjects: Record<NegotiationTone, string> = {
    diplomatic: `Feedback & proposed markups — ${cleanDocName}`,
    firm: `Required revisions prior to signature — ${cleanDocName}`,
    legal: `Legal review observations & proposed redlines — ${cleanDocName}`,
  };

  const openings: Record<NegotiationTone, string> = {
    diplomatic: `Hello,\n\nThank you for sending over the draft agreement (${report.fileName}). We look forward to moving ahead together smoothly.\n\nAfter a careful review, we have ${selectedFindings.length} targeted markup(s) to ensure balanced terms for both sides prior to signature:`,
    firm: `Hello,\n\nWe have completed our review of "${report.fileName}". As currently drafted, ${selectedFindings.length} clause(s) create disproportionate risk that we cannot accept without revision.\n\nPlease incorporate the following changes before we execute the agreement:`,
    legal: `Dear Sir or Madam,\n\nFollowing legal review of "${report.fileName}", we submit ${selectedFindings.length} required amendment(s) to align the draft with applicable law and balanced market standards:`,
  };

  const bulletLines = selectedFindings.map((finding, idx) => {
    const ref = finding.isMissingClause
      ? `${finding.articleRef} (clause to insert)`
      : `${finding.articleRef} [P${finding.page}:§${finding.paragraph}]`;

    if (tone === 'legal') {
      return `${idx + 1}. ${ref} — ${finding.title}\n   • Rationale: ${finding.plainImpact}\n   • Proposed redline: "${finding.suggestedRedline}"`;
    }
    if (tone === 'firm') {
      return `${idx + 1}. ${ref} — ${finding.title}\n   • Required revision: "${finding.suggestedRedline}"`;
    }
    return `${idx + 1}. ${ref} — ${finding.title}\n   • Suggested wording: "${finding.suggestedRedline}"`;
  });

  const closings: Record<NegotiationTone, string> = {
    diplomatic: `Happy to jump on a quick call if helpful to align on any of these items. Once updated, we are ready to sign promptly.\n\nBest regards,`,
    firm: `Please send over a revised copy reflecting these updates so we can proceed to signature without delay.\n\nBest regards,`,
    legal: `Kindly circulate a clean and redlined version incorporating the above clauses for final sign-off.\n\nYours faithfully,`,
  };

  return {
    subject: subjects[tone],
    body: `${openings[tone]}\n\n${bulletLines.join('\n\n')}\n\n${closings[tone]}`,
    tone,
  };
}
