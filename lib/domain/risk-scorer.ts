/**
 * Weighted legal-category risk scoring engine with explainable breakdown.
 * Pure domain logic — zero React, DOM, or HTTP framework coupling.
 */

import type {
  AuditReport,
  CategoryRiskBreakdown,
  FindingScoreContribution,
  Lang,
  RiskCategory,
  RiskFinding,
  RiskLevel,
  RiskScoreBreakdown,
  RiskSeverity,
} from './types';

export const RISK_SCORING_METHODOLOGY_VERSION = '2.0-weighted-categories';
export const CLEAN_BASELINE_SCORE = 14;
export const ACTIVE_BASELINE_SCORE = 12;
export const MIN_ACTIVE_SCORE = 8;
export const MAX_RISK_SCORE = 96;

export const ORDERED_RISK_CATEGORIES: readonly RiskCategory[] = [
  'liability',
  'ip',
  'payment',
  'compliance',
  'termination',
  'confidentiality',
] as const;

export const SEVERITY_BASE_POINTS: Readonly<Record<RiskSeverity, number>> = {
  CRITICAL: 28,
  MEDIUM: 12,
  INFO: 3,
};

/**
 * Category multipliers calibrated by legal and financial blast radius.
 * Uncapped liability and IP ownership capture carry the highest weight.
 */
export const CATEGORY_WEIGHTS: Readonly<Record<RiskCategory, number>> = {
  liability: 1.25,
  ip: 1.2,
  payment: 1.1,
  compliance: 1.05,
  termination: 1.0,
  confidentiality: 0.95,
};

export interface CategoryMetadata {
  label: Record<Lang, string>;
  shortLabel: Record<Lang, string>;
  rationale: Record<Lang, string>;
}

export const CATEGORY_METADATA: Readonly<Record<RiskCategory, CategoryMetadata>> = {
  liability: {
    label: {
      fr: 'Responsabilité & Garantie',
      en: 'Liability & Indemnification',
    },
    shortLabel: {
      fr: 'Responsabilité',
      en: 'Liability',
    },
    rationale: {
      fr: 'Exposition patrimoniale directe et dommages indirects non plafonnés.',
      en: 'Direct balance-sheet exposure and uncapped consequential damages.',
    },
  },
  ip: {
    label: {
      fr: 'Propriété Intellectuelle',
      en: 'Intellectual Property',
    },
    shortLabel: {
      fr: 'Propriété Intel.',
      en: 'IP Rights',
    },
    rationale: {
      fr: 'Transfert prématuré des droits ou capture des créations personnelles.',
      en: 'Premature IP transfer or capture of personal/pre-existing works.',
    },
  },
  payment: {
    label: {
      fr: 'Paiement & Trésorerie',
      en: 'Fees & Payment Terms',
    },
    shortLabel: {
      fr: 'Paiement',
      en: 'Payment',
    },
    rationale: {
      fr: 'Délais de règlement excessifs, retenues de garantie ou dérive de périmètre.',
      en: 'Extended payment terms, unlawful deposit withholdings, or scope creep.',
    },
  },
  compliance: {
    label: {
      fr: 'Conformité & Clauses Restrictives',
      en: 'Legal Compliance & Covenants',
    },
    shortLabel: {
      fr: 'Conformité',
      en: 'Compliance',
    },
    rationale: {
      fr: 'Clauses potentiellement illicites, pénalités abusives ou non-concurrence.',
      en: 'Potentially unenforceable terms, abusive penalties, or broad non-competes.',
    },
  },
  termination: {
    label: {
      fr: 'Résiliation & Durée',
      en: 'Term & Termination',
    },
    shortLabel: {
      fr: 'Résiliation',
      en: 'Termination',
    },
    rationale: {
      fr: 'Préavis asymétriques, reconduction tacite ou absence de kill-fee.',
      en: 'Asymmetric notice periods, tacit renewal traps, or missing kill-fees.',
    },
  },
  confidentiality: {
    label: {
      fr: 'Confidentialité & Données',
      en: 'Confidentiality & Data',
    },
    shortLabel: {
      fr: 'Confidentialité',
      en: 'Confidentiality',
    },
    rationale: {
      fr: 'Durée d’engagement perpétuelle ou périmètre de secret mal borné.',
      en: 'Perpetual confidentiality survival or overly broad NDA scope.',
    },
  },
};

const CATEGORY_SATURATION_BASE_POINTS = 38;

const SEVERITY_SORT_ORDER: Readonly<Record<RiskSeverity, number>> = {
  CRITICAL: 0,
  MEDIUM: 1,
  INFO: 2,
};

const VALID_CATEGORY_SET: ReadonlySet<string> = new Set(ORDERED_RISK_CATEGORIES);

const CATEGORY_INFERENCE_RULES: ReadonlyArray<{
  category: RiskCategory;
  patterns: readonly RegExp[];
}> = [
  {
    category: 'ip',
    patterns: [
      /propri[ée]t[ée]\s+intellectuelle/i,
      /intellectual\s+property/i,
      /\bcession[\s\S]{0,40}(droits|code|livrables)/i,
      /\bip\s+assignment\b/i,
      /\bsides?[\s-]*projects?\b|projets?\s+personnels?/i,
      /\bcopyright\b|\bbrevet\b|\bpatent\b/i,
    ],
  },
  {
    category: 'payment',
    patterns: [
      /d[ée]p[ôo]t\s+de\s+garantie|security\s+deposit/i,
      /\bpaiement\b|\bpayment\b|\bfacture\b|\binvoice\b|\bnet[\s-]*(60|90)\b/i,
      /tr[ée]sorerie|cash[\s-]*flow|\bloyer\b|\brent\b|\btjm\b|\bacompte\b/i,
      /r[ée]visions?|scope\s+creep/i,
    ],
  },
  {
    category: 'liability',
    patterns: [
      /responsabilit[ée]|liability/i,
      /indemnit[ée]\s+d['’]?[ée]viction|indemnification|dommages\s+(directs|indirects)|consequential\s+damages/i,
      /plafond\s+de\s+responsabilit[ée]|liability\s+cap|unlimited\s+liability/i,
    ],
  },
  {
    category: 'termination',
    patterns: [
      /r[ée]siliation|\btermination\b|r[ée]silier|\bterminate\b/i,
      /pr[ée]avis|\bnotice\b|reconduction\s+tacite|tacit\s+renewal/i,
      /kill[\s-]*fee|indemnit[ée]\s+d['’](annulation|immobilisation)|cancellation\s+fee/i,
    ],
  },
  {
    category: 'confidentiality',
    patterns: [
      /confidentialit[ée]|confidentiality|\bnda\b|non[\s-]*disclosure/i,
      /\bsecret\b|domaine\s+public|public\s+domain|\brgpd\b|\bgdpr\b/i,
    ],
  },
  {
    category: 'compliance',
    patterns: [
      /non[\s-]*concurrence|non[\s-]*compete|exclusivit[ée]/i,
      /forfait[\s-]*jours|heures\s+suppl[ée]mentaires|overtime|d[ée]connexion|disconnect/i,
      /clause\s+p[ée]nale|penalty\s+clause|illicite|unlawful|abusive|conformit[ée]|compliance/i,
    ],
  },
];

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Diminishing marginal impact within the same legal category prevents
 * repeated minor alerts in one area from distorting the overall score.
 */
export function getDiminishingFactor(occurrenceIndexInCategory: number): number {
  if (occurrenceIndexInCategory <= 0) return 1.0;
  if (occurrenceIndexInCategory === 1) return 0.65;
  return 0.4;
}

export function resolveRiskLevel(score: number): RiskLevel {
  if (score >= 70) return 'HIGH';
  if (score >= 40) return 'MEDIUM';
  return 'LOW';
}

export function inferFindingCategory(
  finding: Partial<Pick<RiskFinding, 'title' | 'articleRef' | 'plainImpact'>>
): RiskCategory {
  const haystack = `${finding.title ?? ''} ${finding.articleRef ?? ''} ${finding.plainImpact ?? ''}`.trim();
  if (!haystack) return 'compliance';

  for (const rule of CATEGORY_INFERENCE_RULES) {
    if (rule.patterns.some((pattern) => pattern.test(haystack))) {
      return rule.category;
    }
  }

  return 'compliance';
}

export function resolveFindingCategory(
  finding: Partial<Pick<RiskFinding, 'title' | 'articleRef' | 'plainImpact'>> & {
    category?: unknown;
  }
): RiskCategory {
  if (typeof finding.category === 'string' && VALID_CATEGORY_SET.has(finding.category)) {
    return finding.category as RiskCategory;
  }
  return inferFindingCategory(finding);
}

function compareFindingsDeterministically(a: RiskFinding, b: RiskFinding): number {
  const sevDiff = (SEVERITY_SORT_ORDER[a.severity] ?? 2) - (SEVERITY_SORT_ORDER[b.severity] ?? 2);
  if (sevDiff !== 0) return sevDiff;
  if (a.page !== b.page) return a.page - b.page;
  if (a.paragraph !== b.paragraph) return a.paragraph - b.paragraph;
  return a.id.localeCompare(b.id);
}

function computeWeightShares(): Record<RiskCategory, number> {
  const totalWeight = ORDERED_RISK_CATEGORIES.reduce(
    (sum, category) => sum + CATEGORY_WEIGHTS[category],
    0
  );
  const shares = {} as Record<RiskCategory, number>;
  let allocated = 0;

  for (let i = 0; i < ORDERED_RISK_CATEGORIES.length; i += 1) {
    const category = ORDERED_RISK_CATEGORIES[i];
    if (i === ORDERED_RISK_CATEGORIES.length - 1) {
      shares[category] = Math.max(0, 100 - allocated);
    } else {
      const pct = Math.round((CATEGORY_WEIGHTS[category] / totalWeight) * 100);
      shares[category] = pct;
      allocated += pct;
    }
  }

  return shares;
}

const WEIGHT_SHARES_PCT = computeWeightShares();

/**
 * Computes the weighted legal-category risk score (0–100) and a complete,
 * order-invariant explainable breakdown across all 6 legal categories.
 */
export function scoreContractRisk(findings: readonly RiskFinding[]): RiskScoreBreakdown {
  if (findings.length === 0) {
    const emptyCategories: CategoryRiskBreakdown[] = ORDERED_RISK_CATEGORIES.map((category) => ({
      category,
      weight: CATEGORY_WEIGHTS[category],
      weightSharePct: WEIGHT_SHARES_PCT[category],
      score: 0,
      contributionPoints: 0,
      contributionSharePct: 0,
      findingCount: 0,
      criticalCount: 0,
      mediumCount: 0,
      infoCount: 0,
      findingIds: [],
      topDriverTitle: null,
    }));

    return {
      methodologyVersion: RISK_SCORING_METHODOLOGY_VERSION,
      overallScore: CLEAN_BASELINE_SCORE,
      baselineScore: CLEAN_BASELINE_SCORE,
      rawPenaltyPoints: 0,
      clamped: false,
      riskLevel: resolveRiskLevel(CLEAN_BASELINE_SCORE),
      categories: emptyCategories,
      topDrivers: [],
    };
  }

  const grouped = new Map<RiskCategory, RiskFinding[]>();
  for (const category of ORDERED_RISK_CATEGORIES) {
    grouped.set(category, []);
  }

  for (const finding of findings) {
    const category = resolveFindingCategory(finding);
    const bucket = grouped.get(category);
    if (bucket) {
      bucket.push(finding);
    }
  }

  const drivers: FindingScoreContribution[] = [];
  const rawCategoryEntries: Array<{
    category: RiskCategory;
    weight: number;
    rawPoints: number;
    criticalCount: number;
    mediumCount: number;
    infoCount: number;
    sortedFindings: RiskFinding[];
  }> = [];

  let totalRawPenaltyPoints = 0;

  for (const category of ORDERED_RISK_CATEGORIES) {
    const bucket = [...(grouped.get(category) ?? [])].sort(compareFindingsDeterministically);
    const weight = CATEGORY_WEIGHTS[category];
    let categoryPoints = 0;
    let criticalCount = 0;
    let mediumCount = 0;
    let infoCount = 0;

    bucket.forEach((finding, index) => {
      if (finding.severity === 'CRITICAL') criticalCount += 1;
      else if (finding.severity === 'MEDIUM') mediumCount += 1;
      else infoCount += 1;

      const basePoints = SEVERITY_BASE_POINTS[finding.severity] ?? SEVERITY_BASE_POINTS.MEDIUM;
      const diminishingFactor = getDiminishingFactor(index);
      const weightedPoints = roundOneDecimal(basePoints * weight * diminishingFactor);

      categoryPoints += weightedPoints;
      drivers.push({
        findingId: finding.id,
        title: finding.title,
        category,
        severity: finding.severity,
        basePoints,
        categoryWeight: weight,
        diminishingFactor,
        weightedPoints,
      });
    });

    const roundedCategoryPoints = roundOneDecimal(categoryPoints);
    totalRawPenaltyPoints += roundedCategoryPoints;

    rawCategoryEntries.push({
      category,
      weight,
      rawPoints: roundedCategoryPoints,
      criticalCount,
      mediumCount,
      infoCount,
      sortedFindings: bucket,
    });
  }

  totalRawPenaltyPoints = roundOneDecimal(totalRawPenaltyPoints);
  const unclampedScore = Math.round(ACTIVE_BASELINE_SCORE + totalRawPenaltyPoints);
  const overallScore = Math.max(MIN_ACTIVE_SCORE, Math.min(MAX_RISK_SCORE, unclampedScore));
  const clamped = overallScore !== unclampedScore;

  // Allocate exact integer contribution percentages summing to 100% across active categories
  const shareMap = new Map<RiskCategory, number>();
  const activeEntries = rawCategoryEntries.filter((entry) => entry.rawPoints > 0);
  if (totalRawPenaltyPoints > 0 && activeEntries.length > 0) {
    const remainders = activeEntries.map((entry) => {
      const exact = (entry.rawPoints / totalRawPenaltyPoints) * 100;
      const floored = Math.floor(exact);
      return {
        category: entry.category,
        floored,
        remainder: exact - floored,
      };
    });

    let remainingPct = 100 - remainders.reduce((acc, item) => acc + item.floored, 0);
    remainders.sort((a, b) => b.remainder - a.remainder);

    for (const item of remainders) {
      const extra = remainingPct > 0 ? 1 : 0;
      if (remainingPct > 0) remainingPct -= 1;
      shareMap.set(item.category, item.floored + extra);
    }
  }

  const categories: CategoryRiskBreakdown[] = rawCategoryEntries.map((entry) => {
    const categoryScore =
      entry.rawPoints === 0
        ? 0
        : Math.min(
            100,
            Math.round((entry.rawPoints / (CATEGORY_SATURATION_BASE_POINTS * entry.weight)) * 100)
          );

    return {
      category: entry.category,
      weight: entry.weight,
      weightSharePct: WEIGHT_SHARES_PCT[entry.category],
      score: categoryScore,
      contributionPoints: entry.rawPoints,
      contributionSharePct: shareMap.get(entry.category) ?? 0,
      findingCount: entry.sortedFindings.length,
      criticalCount: entry.criticalCount,
      mediumCount: entry.mediumCount,
      infoCount: entry.infoCount,
      findingIds: entry.sortedFindings.map((f) => f.id),
      topDriverTitle: entry.sortedFindings[0]?.title ?? null,
    };
  });

  categories.sort((a, b) => {
    if (b.contributionPoints !== a.contributionPoints) {
      return b.contributionPoints - a.contributionPoints;
    }
    return b.weight - a.weight;
  });

  drivers.sort((a, b) => {
    if (b.weightedPoints !== a.weightedPoints) {
      return b.weightedPoints - a.weightedPoints;
    }
    return a.findingId.localeCompare(b.findingId);
  });

  return {
    methodologyVersion: RISK_SCORING_METHODOLOGY_VERSION,
    overallScore,
    baselineScore: ACTIVE_BASELINE_SCORE,
    rawPenaltyPoints: totalRawPenaltyPoints,
    clamped,
    riskLevel: resolveRiskLevel(overallScore),
    categories,
    topDrivers: drivers,
  };
}

/**
 * Convenience helper returning the integer 0–100 weighted contract risk score.
 */
export function computeRiskScore(findings: readonly RiskFinding[]): number {
  return scoreContractRisk(findings).overallScore;
}

/**
 * Generates concise, localized explanation points summarizing which legal
 * categories drive the contract's overall risk score.
 */
export function explainRiskBreakdown(breakdown: RiskScoreBreakdown, lang: Lang): string[] {
  const active = breakdown.categories.filter((c) => c.findingCount > 0);
  if (active.length === 0) {
    return [
      lang === 'fr'
        ? `Score de base ${breakdown.overallScore}/100 : aucune clause critique ou déséquilibrée détectée.`
        : `Baseline score ${breakdown.overallScore}/100: no critical or imbalanced clauses detected.`,
    ];
  }

  return active.slice(0, 3).map((cat) => {
    const label = CATEGORY_METADATA[cat.category].label[lang];
    return lang === 'fr'
      ? `${label} (poids ×${cat.weight.toFixed(2)}) : ${cat.contributionSharePct}% du risque (${cat.findingCount} clause(s), +${cat.contributionPoints} pts).`
      : `${label} (weight ×${cat.weight.toFixed(2)}): ${cat.contributionSharePct}% of risk (${cat.findingCount} finding(s), +${cat.contributionPoints} pts).`;
  });
}

export type TelemetryTone = 'critical' | 'caution' | 'safe' | 'neutral';

export interface CategoryTelemetryRow {
  category: RiskCategory;
  label: string;
  shortLabel: string;
  rationale: string;
  score: number;
  tone: TelemetryTone;
  weight: number;
  weightSharePct: number;
  contributionPoints: number;
  contributionSharePct: number;
  findingCount: number;
  criticalCount: number;
  mediumCount: number;
  infoCount: number;
  findingIds: string[];
  topDriverTitle: string | null;
  isActive: boolean;
}

export interface MethodologyCategoryWeightRow {
  category: RiskCategory;
  label: string;
  rationale: string;
  weight: number;
  weightSharePct: number;
}

export interface MethodologyAuditSummary {
  methodologyVersion: string;
  baselineScore: number;
  rawPenaltyPoints: number;
  unclampedScore: number;
  overallScore: number;
  clamped: boolean;
  minActiveScore: number;
  maxRiskScore: number;
  riskLevel: RiskLevel;
  hasFindings: boolean;
  severityPoints: Readonly<Record<RiskSeverity, number>>;
  diminishingSchedule: readonly { occurrenceLabel: string; multiplier: number }[];
  categoryWeights: MethodologyCategoryWeightRow[];
}

/**
 * Returns the report's persisted RiskScoreBreakdown when structurally valid,
 * or deterministically recomputes it from findings for legacy saved reports.
 */
export function resolveReportRiskBreakdown(
  report: Pick<AuditReport, 'riskBreakdown' | 'findings'>
): RiskScoreBreakdown {
  const existing = report.riskBreakdown;
  if (
    existing &&
    Array.isArray(existing.categories) &&
    existing.categories.length === ORDERED_RISK_CATEGORIES.length &&
    Array.isArray(existing.topDrivers) &&
    typeof existing.overallScore === 'number'
  ) {
    return existing;
  }
  return scoreContractRisk(report.findings ?? []);
}

export function resolveCategoryTelemetryTone(category: CategoryRiskBreakdown): TelemetryTone {
  if (category.findingCount === 0) return 'neutral';
  if (category.criticalCount > 0 || category.score >= 70) return 'critical';
  if (category.mediumCount > 0 || category.score >= 40) return 'caution';
  return 'safe';
}

/**
 * Builds localized, display-ready telemetry rows across all 6 legal categories.
 */
export function buildCategoryTelemetryRows(
  breakdown: RiskScoreBreakdown,
  lang: Lang
): CategoryTelemetryRow[] {
  const byCategory = new Map<RiskCategory, CategoryRiskBreakdown>();
  for (const item of breakdown.categories) {
    byCategory.set(item.category, item);
  }

  const ordered = breakdown.categories.length === ORDERED_RISK_CATEGORIES.length
    ? breakdown.categories
    : ORDERED_RISK_CATEGORIES.map((category) => {
        const found = byCategory.get(category);
        return (
          found ?? {
            category,
            weight: CATEGORY_WEIGHTS[category],
            weightSharePct: WEIGHT_SHARES_PCT[category],
            score: 0,
            contributionPoints: 0,
            contributionSharePct: 0,
            findingCount: 0,
            criticalCount: 0,
            mediumCount: 0,
            infoCount: 0,
            findingIds: [],
            topDriverTitle: null,
          }
        );
      });

  return ordered.map((cat) => {
    const meta = CATEGORY_METADATA[cat.category];
    return {
      category: cat.category,
      label: meta.label[lang],
      shortLabel: meta.shortLabel[lang],
      rationale: meta.rationale[lang],
      score: Math.max(0, Math.min(100, Math.round(cat.score))),
      tone: resolveCategoryTelemetryTone(cat),
      weight: cat.weight,
      weightSharePct: cat.weightSharePct,
      contributionPoints: cat.contributionPoints,
      contributionSharePct: cat.contributionSharePct,
      findingCount: cat.findingCount,
      criticalCount: cat.criticalCount,
      mediumCount: cat.mediumCount,
      infoCount: cat.infoCount,
      findingIds: [...cat.findingIds],
      topDriverTitle: cat.topDriverTitle,
      isActive: cat.findingCount > 0,
    };
  });
}

/**
 * Builds live mathematical methodology parameters for the "Méthodologie du Score" drawer.
 */
export function buildMethodologySummary(
  breakdown: RiskScoreBreakdown,
  lang: Lang
): MethodologyAuditSummary {
  const hasFindings = breakdown.categories.some((c) => c.findingCount > 0);
  const unclampedScore = Math.round(breakdown.baselineScore + breakdown.rawPenaltyPoints);

  return {
    methodologyVersion: breakdown.methodologyVersion || RISK_SCORING_METHODOLOGY_VERSION,
    baselineScore: breakdown.baselineScore,
    rawPenaltyPoints: breakdown.rawPenaltyPoints,
    unclampedScore,
    overallScore: breakdown.overallScore,
    clamped: breakdown.clamped,
    minActiveScore: MIN_ACTIVE_SCORE,
    maxRiskScore: MAX_RISK_SCORE,
    riskLevel: breakdown.riskLevel,
    hasFindings,
    severityPoints: SEVERITY_BASE_POINTS,
    diminishingSchedule: [
      {
        occurrenceLabel: lang === 'fr' ? '1re clause dans la catégorie' : '1st finding in category',
        multiplier: getDiminishingFactor(0),
      },
      {
        occurrenceLabel: lang === 'fr' ? '2e clause dans la catégorie' : '2nd finding in category',
        multiplier: getDiminishingFactor(1),
      },
      {
        occurrenceLabel: lang === 'fr' ? '3e clause et suivantes' : '3rd+ finding in category',
        multiplier: getDiminishingFactor(2),
      },
    ],
    categoryWeights: ORDERED_RISK_CATEGORIES.map((category) => ({
      category,
      label: CATEGORY_METADATA[category].label[lang],
      rationale: CATEGORY_METADATA[category].rationale[lang],
      weight: CATEGORY_WEIGHTS[category],
      weightSharePct: WEIGHT_SHARES_PCT[category],
    })),
  };
}

/**
 * Filters findings by both severity tab and optional legal risk category.
 */
export function filterFindings(
  findings: readonly RiskFinding[],
  severityFilter: 'ALL' | RiskSeverity,
  categoryFilter: 'ALL' | RiskCategory
): RiskFinding[] {
  return findings.filter((finding) => {
    if (severityFilter !== 'ALL' && finding.severity !== severityFilter) {
      return false;
    }
    if (categoryFilter !== 'ALL' && resolveFindingCategory(finding) !== categoryFilter) {
      return false;
    }
    return true;
  });
}
