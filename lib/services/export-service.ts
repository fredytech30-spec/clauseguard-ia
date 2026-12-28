/**
 * Multi-format audit export service (Markdown, JSON, and browser download helpers).
 * Pure formatters have zero DOM/React coupling for deterministic unit testing.
 */

import { computeContractRedlineComparison } from '../domain/diff-engine';
import {
  CATEGORY_METADATA,
  resolveFindingCategory,
  resolveReportRiskBreakdown,
} from '../domain/risk-scorer';
import type {
  AuditReport,
  ContractRole,
  ContractType,
  Lang,
  RiskFinding,
  RiskLevel,
  RiskSeverity,
} from '../domain/types';

export type ExportFormat = 'pdf' | 'markdown' | 'json';

export interface AuditExportOptions {
  lang?: Lang;
  selectedIds?: readonly string[];
  includeSourceText?: boolean;
  exportedAt?: string;
}

const ROLE_LABELS: Record<Lang, Record<ContractRole, string>> = {
  fr: {
    freelancer: 'Freelance / Prestataire',
    tenant: 'Locataire',
    client: 'Client / Donneur d’ordre',
    employee: 'Salarié',
  },
  en: {
    freelancer: 'Freelancer / Contractor',
    tenant: 'Tenant',
    client: 'Client / Buyer',
    employee: 'Employee',
  },
};

const CONTRACT_TYPE_LABELS: Record<Lang, Record<ContractType, string>> = {
  fr: {
    freelance: 'Contrat de prestation',
    lease: 'Bail locatif',
    employment: 'Contrat de travail',
    nda: 'Accord de confidentialité (NDA)',
  },
  en: {
    freelance: 'Freelance Agreement',
    lease: 'Lease Agreement',
    employment: 'Employment Contract',
    nda: 'Non-Disclosure Agreement',
  },
};

const RISK_LEVEL_LABELS: Record<Lang, Record<RiskLevel, string>> = {
  fr: {
    HIGH: 'Risque élevé',
    MEDIUM: 'Risque modéré',
    LOW: 'Risque maîtrisé',
  },
  en: {
    HIGH: 'High Risk',
    MEDIUM: 'Moderate Risk',
    LOW: 'Low Risk',
  },
};

const SEVERITY_LABELS: Record<Lang, Record<RiskSeverity, string>> = {
  fr: {
    CRITICAL: 'CRITIQUE',
    MEDIUM: 'VIGILANCE',
    INFO: 'CONFORME',
  },
  en: {
    CRITICAL: 'CRITICAL',
    MEDIUM: 'CAUTION',
    INFO: 'COMPLIANT',
  },
};

function sanitizeMarkdownCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function formatDateSegment(iso?: string): string {
  if (!iso) return '';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString().slice(0, 10);
}

function formatLocalizedDateTime(iso: string, lang: Lang): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'UTC',
    }).format(parsed);
  } catch {
    return parsed.toISOString();
  }
}

/**
 * Generates a safe, deterministic download filename from the source document name.
 */
export function buildExportFilename(
  fileName: string,
  ext: 'md' | 'json',
  analyzedAt?: string
): string {
  const withoutExt = fileName.replace(/\.[a-z0-9]{1,8}$/i, '');
  const slug = withoutExt
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  const base = slug || 'contract-audit';
  const datePart = formatDateSegment(analyzedAt);
  return datePart ? `${base}-audit-${datePart}.${ext}` : `${base}-audit.${ext}`;
}

function formatBlockquote(quote: string): string {
  return quote
    .split(/\r?\n/)
    .map((line) => `> ${line}`)
    .join('\n');
}

function formatFindingMarkdown(
  finding: RiskFinding,
  index: number,
  lang: Lang,
  isSelected: boolean
): string {
  const category = resolveFindingCategory(finding);
  const categoryLabel = CATEGORY_METADATA[category].label[lang];
  const severity = SEVERITY_LABELS[lang][finding.severity];
  const flags: string[] = [];

  if (finding.verifiedQuote) {
    flags.push(lang === 'fr' ? 'Citation vérifiée' : 'Verified quote');
  }
  if (finding.isMissingClause) {
    flags.push(lang === 'fr' ? 'Clause absente' : 'Missing clause');
  }
  if (isSelected) {
    flags.push(lang === 'fr' ? 'Sélectionnée pour négociation' : 'Staged for negotiation');
  }

  const lines: string[] = [
    `### ${index + 1}. [${severity}] ${finding.title}`,
    '',
    `- **${lang === 'fr' ? 'Référence' : 'Reference'}** : ${finding.articleRef} (P.${finding.page} · §${finding.paragraph})`,
    `- **${lang === 'fr' ? 'Domaine juridique' : 'Legal Domain'}** : ${categoryLabel}`,
    `- **${lang === 'fr' ? 'Enjeu financier' : 'Financial Exposure'}** : ${finding.financialExposure}`,
  ];

  if (flags.length > 0) {
    lines.push(
      `- **${lang === 'fr' ? 'Statut' : 'Status'}** : ${flags.join(' · ')}`
    );
  }

  if (finding.exactQuote.trim()) {
    lines.push('', formatBlockquote(`« ${finding.exactQuote.trim()} »`));
  }

  lines.push(
    '',
    `**${lang === 'fr' ? 'Analyse & impact' : 'Impact Analysis'} :** ${finding.plainImpact}`,
    '',
    `**${lang === 'fr' ? 'Contre-proposition recommandée (Redline)' : 'Recommended Redline'} :** ${finding.suggestedRedline}`
  );

  return lines.join('\n');
}

/**
 * Formats an AuditReport into a cabinet-grade, structured Markdown report (FR/EN).
 */
export function formatAuditMarkdown(
  report: AuditReport,
  options: AuditExportOptions = {}
): string {
  const lang: Lang = options.lang ?? 'fr';
  const selectedIds = options.selectedIds ?? [];
  const selectedSet = new Set(selectedIds);
  const includeSourceText = options.includeSourceText ?? false;

  const breakdown = resolveReportRiskBreakdown(report);
  const redline = computeContractRedlineComparison(report, selectedIds);
  const score = Math.round(report.riskScore);
  const dateLabel = formatLocalizedDateTime(report.analyzedAt, lang);
  const modeLabel =
    report.mode === 'ai'
      ? lang === 'fr'
        ? 'Audit IA'
        : 'AI Audit'
      : lang === 'fr'
        ? 'Moteur Déterministe'
        : 'Deterministic Engine';

  const criticalCount = report.findings.filter((f) => f.severity === 'CRITICAL').length;
  const mediumCount = report.findings.filter((f) => f.severity === 'MEDIUM').length;
  const infoCount = report.findings.filter((f) => f.severity === 'INFO').length;

  const sections: string[] = [];

  sections.push(
    lang === 'fr'
      ? `# ClauseGuard IA — Rapport d'Audit Contractuel`
      : `# ClauseGuard IA — Contract Audit Report`,
    '',
    `## ${lang === 'fr' ? '1. Synthèse exécutive' : '1. Executive Summary'}`,
    '',
    `| ${lang === 'fr' ? 'Champ' : 'Field'} | ${lang === 'fr' ? 'Valeur' : 'Value'} |`,
    '| --- | --- |',
    `| **${lang === 'fr' ? 'Document' : 'Document'}** | ${sanitizeMarkdownCell(report.fileName)} |`,
    `| **${lang === 'fr' ? 'Type de contrat' : 'Contract Type'}** | ${CONTRACT_TYPE_LABELS[lang][report.contractType]} |`,
    `| **${lang === 'fr' ? 'Rôle audité' : 'Audited Role'}** | ${ROLE_LABELS[lang][report.userRole]} |`,
    `| **${lang === 'fr' ? 'Date d’analyse' : 'Analyzed At'}** | ${sanitizeMarkdownCell(dateLabel)} |`,
    `| **${lang === 'fr' ? 'Moteur' : 'Engine'}** | ${modeLabel} |`,
    `| **${lang === 'fr' ? 'Confidentialité' : 'Privacy'}** | ${
      report.zeroRetention
        ? lang === 'fr'
          ? 'Zéro Rétention'
          : 'Zero-Retention'
        : lang === 'fr'
          ? 'Historique local'
          : 'Local Vault'
    } · ${report.piiRedactedCount} PII |`,
    `| **${lang === 'fr' ? 'Indice de risque' : 'Risk Score'}** | **${score}/100** (${RISK_LEVEL_LABELS[lang][breakdown.riskLevel]}) |`,
    `| **${lang === 'fr' ? 'Exposition financière' : 'Financial Exposure'}** | ${sanitizeMarkdownCell(report.financialHeadline)} |`,
    `| **${lang === 'fr' ? 'Répartition clauses' : 'Findings Breakdown'}** | ${criticalCount} ${
      lang === 'fr' ? 'critiques' : 'critical'
    } · ${mediumCount} ${lang === 'fr' ? 'vigilance' : 'caution'} · ${infoCount} ${
      lang === 'fr' ? 'conformes' : 'compliant'
    } |`
  );

  if (redline.appliedCount > 0) {
    sections.push(
      `| **${lang === 'fr' ? 'Score V2 projeté' : 'Projected V2 Score'}** | ${redline.afterScore}/100 (${redline.scoreDelta} pts, ${redline.appliedCount} redline(s)) |`
    );
  }

  if (report.summaryPoints.length > 0) {
    sections.push('', `### ${lang === 'fr' ? 'Points clés' : 'Key Takeaways'}`, '');
    for (const point of report.summaryPoints) {
      sections.push(`- ${point}`);
    }
  }

  sections.push(
    '',
    `## ${lang === 'fr' ? '2. Télémétrie des risques par catégorie' : '2. Category Risk Telemetry'}`,
    '',
    lang === 'fr'
      ? '| Catégorie | Score (/100) | Pondération | Contribution | Clauses |'
      : '| Category | Score (/100) | Weight Share | Contribution | Findings |',
    '| --- | ---: | ---: | ---: | ---: |'
  );

  for (const cat of breakdown.categories) {
    const label = sanitizeMarkdownCell(CATEGORY_METADATA[cat.category].label[lang]);
    sections.push(
      `| ${label} | ${cat.score}/100 | ${cat.weightSharePct}% | ${cat.contributionSharePct}% (${cat.contributionPoints} pts) | ${cat.findingCount} |`
    );
  }

  sections.push(
    '',
    `## ${lang === 'fr' ? '3. Analyse détaillée des clauses' : '3. Detailed Clause Analysis'}`
  );

  if (report.findings.length === 0) {
    sections.push(
      '',
      lang === 'fr'
        ? '_Aucune clause à risque détectée dans ce document._'
        : '_No risky clauses detected in this document._'
    );
  } else {
    report.findings.forEach((finding, index) => {
      sections.push(
        '',
        formatFindingMarkdown(finding, index, lang, selectedSet.has(finding.id))
      );
    });
  }

  if (includeSourceText && report.paragraphs.length > 0) {
    sections.push(
      '',
      `## ${lang === 'fr' ? '4. Texte source indexé' : '4. Indexed Source Text'}`
    );
    for (const para of report.paragraphs) {
      sections.push('', `**P.${para.page} · §${para.paragraph}** — ${para.text}`);
    }
  }

  sections.push(
    '',
    '---',
    '',
    lang === 'fr'
      ? '_Avertissement : ClauseGuard IA fournit une analyse informative et une aide à la rédaction contractuelle. Cet outil ne constitue pas un conseil juridique au sens de la loi du 31 décembre 1971 et ne remplace pas un avocat inscrit au barreau._'
      : '_Disclaimer: ClauseGuard IA provides informational contract analysis and drafting assistance. This tool does not constitute formal legal advice and does not replace a licensed attorney._'
  );

  return sections.join('\n');
}

/**
 * Formats an AuditReport into a deterministic, schema-versioned JSON payload.
 */
export function formatAuditJson(
  report: AuditReport,
  options: AuditExportOptions = {}
): string {
  const lang: Lang = options.lang ?? 'fr';
  const selectedIds = options.selectedIds ?? [];
  const selectedSet = new Set(selectedIds);
  const breakdown = resolveReportRiskBreakdown(report);
  const redline = computeContractRedlineComparison(report, selectedIds);

  const payload = {
    schemaVersion: '1.0',
    generator: 'ClauseGuard IA',
    exportedAt: options.exportedAt ?? new Date().toISOString(),
    lang,
    summary: {
      id: report.id,
      fileName: report.fileName,
      contractType: report.contractType,
      userRole: report.userRole,
      riskScore: Math.round(report.riskScore),
      riskLevel: breakdown.riskLevel,
      projectedV2Score: redline.afterScore,
      projectedScoreDelta: redline.scoreDelta,
      financialHeadline: report.financialHeadline,
      analyzedAt: report.analyzedAt,
      mode: report.mode,
      zeroRetention: report.zeroRetention,
      piiRedactedCount: report.piiRedactedCount,
      totalParagraphs: report.paragraphs.length,
      totalFindings: report.findings.length,
      selectedForNegotiationCount: selectedIds.length,
    },
    riskBreakdown: breakdown,
    findings: report.findings.map((finding) => ({
      ...finding,
      category: resolveFindingCategory(finding),
      selectedForNegotiation: selectedSet.has(finding.id),
    })),
    paragraphs: report.paragraphs,
    summaryPoints: report.summaryPoints,
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Triggers a client-side Blob file download safely. Returns true on success.
 */
export function downloadExportedFile(
  content: string,
  filename: string,
  mimeType: string
): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }

  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 0);
    return true;
  } catch {
    return false;
  }
}
