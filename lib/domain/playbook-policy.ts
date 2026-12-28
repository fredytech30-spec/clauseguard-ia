/**
 * Pure domain module for ClauseGuard's customizable Playbook Studio policy.
 * Handles presets, strict normalization/sanitization, localized summaries,
 * AI prompt guidance formatting, and deterministic rule threshold evaluation.
 * Zero React, DOM, or HTTP coupling.
 */

import {
  DEPOSIT_REQUIREMENT_OPTIONS,
  IP_ASSIGNMENT_TIMINGS,
  LIABILITY_CAP_MONTHS_OPTIONS,
  PAYMENT_TERMS_DAYS_OPTIONS,
  type CustomPlaybookPolicy,
  type DepositRequirementPct,
  type IpAssignmentTiming,
  type Lang,
  type LiabilityCapMonths,
  type PaymentTermsDays,
  type PlaybookPolicyPresetId,
  type RiskSeverity,
} from './types';

export const PLAYBOOK_STORAGE_KEY = 'clauseguard_playbook_policy_v1';

export const DEFAULT_PLAYBOOK_POLICY: CustomPlaybookPolicy = {
  presetId: 'protective_freelance',
  liability: {
    maxCapMonths: 12,
    requireIndirectDamagesExclusion: true,
    violationSeverity: 'CRITICAL',
  },
  payment: {
    maxPaymentDays: 30,
    requireDepositPct: 30,
    requireLatePenaltyClause: true,
  },
  ip: {
    assignmentTiming: 'upon_full_payment',
    protectBackgroundIp: true,
    protectPersonalProjects: true,
  },
};

export interface PlaybookPolicyPreset {
  id: Exclude<PlaybookPolicyPresetId, 'custom'>;
  name: Record<Lang, string>;
  badge: Record<Lang, string>;
  description: Record<Lang, string>;
  policy: CustomPlaybookPolicy;
}

export const PLAYBOOK_POLICY_PRESETS: readonly PlaybookPolicyPreset[] = [
  {
    id: 'protective_freelance',
    name: {
      fr: 'Freelance & Studio Protecteur',
      en: 'Protective Freelance & Studio',
    },
    badge: {
      fr: 'Recommandé',
      en: 'Recommended',
    },
    description: {
      fr: 'Plafond 12 mois, paiement ≤ 30 j avec acompte 30 %, cession PI après paiement intégral.',
      en: '12-month cap, Net-30 max with 30% deposit, IP transfer only upon full payment.',
    },
    policy: DEFAULT_PLAYBOOK_POLICY,
  },
  {
    id: 'balanced_standard',
    name: {
      fr: 'Standard Équilibré FR / EU',
      en: 'Balanced FR / EU Standard',
    },
    badge: {
      fr: 'B2B Classique',
      en: 'B2B Standard',
    },
    description: {
      fr: 'Plafond 12 mois, paiement ≤ 45 j (L.441-10), acompte 20 %, cession PI par jalon payé.',
      en: '12-month cap, Net-45 max, 20% deposit, pro-rata milestone IP transfer.',
    },
    policy: {
      presetId: 'balanced_standard',
      liability: {
        maxCapMonths: 12,
        requireIndirectDamagesExclusion: true,
        violationSeverity: 'CRITICAL',
      },
      payment: {
        maxPaymentDays: 45,
        requireDepositPct: 20,
        requireLatePenaltyClause: true,
      },
      ip: {
        assignmentTiming: 'milestone_payment',
        protectBackgroundIp: true,
        protectPersonalProjects: true,
      },
    },
  },
  {
    id: 'strict_enterprise',
    name: {
      fr: 'Bouclier Trésorerie & Risque Zéro',
      en: 'Cashflow Shield & Strict Cap',
    },
    badge: {
      fr: 'Tolérance Zéro',
      en: 'Strict Guard',
    },
    description: {
      fr: 'Plafond strict 3 mois, paiement ≤ 15 j, acompte 50 %, protection maximale PI & projets perso.',
      en: 'Strict 3-month cap, Net-15 max, 50% upfront deposit, full background & side-project IP shield.',
    },
    policy: {
      presetId: 'strict_enterprise',
      liability: {
        maxCapMonths: 3,
        requireIndirectDamagesExclusion: true,
        violationSeverity: 'CRITICAL',
      },
      payment: {
        maxPaymentDays: 15,
        requireDepositPct: 50,
        requireLatePenaltyClause: true,
      },
      ip: {
        assignmentTiming: 'upon_full_payment',
        protectBackgroundIp: true,
        protectPersonalProjects: true,
      },
    },
  },
];

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pickFromAllowed<T extends string | number>(
  value: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

export function arePoliciesCoreEqual(
  a: CustomPlaybookPolicy,
  b: CustomPlaybookPolicy
): boolean {
  return (
    a.liability.maxCapMonths === b.liability.maxCapMonths &&
    a.liability.requireIndirectDamagesExclusion ===
      b.liability.requireIndirectDamagesExclusion &&
    a.liability.violationSeverity === b.liability.violationSeverity &&
    a.payment.maxPaymentDays === b.payment.maxPaymentDays &&
    a.payment.requireDepositPct === b.payment.requireDepositPct &&
    a.payment.requireLatePenaltyClause === b.payment.requireLatePenaltyClause &&
    a.ip.assignmentTiming === b.ip.assignmentTiming &&
    a.ip.protectBackgroundIp === b.ip.protectBackgroundIp &&
    a.ip.protectPersonalProjects === b.ip.protectPersonalProjects
  );
}

export function detectMatchingPreset(
  policy: CustomPlaybookPolicy
): PlaybookPolicyPresetId {
  for (const preset of PLAYBOOK_POLICY_PRESETS) {
    if (arePoliciesCoreEqual(policy, preset.policy)) {
      return preset.id;
    }
  }
  return 'custom';
}

/**
 * Safely validates & normalizes an untrusted playbook policy payload
 * (from localStorage or API body) into a strictly bounded `CustomPlaybookPolicy`.
 */
export function normalizePlaybookPolicy(raw: unknown): CustomPlaybookPolicy {
  if (!isPlainRecord(raw)) {
    return { ...DEFAULT_PLAYBOOK_POLICY };
  }

  const rawLiability = isPlainRecord(raw.liability) ? raw.liability : {};
  const rawPayment = isPlainRecord(raw.payment) ? raw.payment : {};
  const rawIp = isPlainRecord(raw.ip) ? raw.ip : {};

  const maxCapMonths = pickFromAllowed<LiabilityCapMonths>(
    rawLiability.maxCapMonths,
    LIABILITY_CAP_MONTHS_OPTIONS,
    DEFAULT_PLAYBOOK_POLICY.liability.maxCapMonths
  );
  const requireIndirectDamagesExclusion =
    typeof rawLiability.requireIndirectDamagesExclusion === 'boolean'
      ? rawLiability.requireIndirectDamagesExclusion
      : DEFAULT_PLAYBOOK_POLICY.liability.requireIndirectDamagesExclusion;
  const violationSeverity: Extract<RiskSeverity, 'CRITICAL' | 'MEDIUM'> =
    rawLiability.violationSeverity === 'MEDIUM' ? 'MEDIUM' : 'CRITICAL';

  const maxPaymentDays = pickFromAllowed<PaymentTermsDays>(
    rawPayment.maxPaymentDays,
    PAYMENT_TERMS_DAYS_OPTIONS,
    DEFAULT_PLAYBOOK_POLICY.payment.maxPaymentDays
  );
  const requireDepositPct = pickFromAllowed<DepositRequirementPct>(
    rawPayment.requireDepositPct,
    DEPOSIT_REQUIREMENT_OPTIONS,
    DEFAULT_PLAYBOOK_POLICY.payment.requireDepositPct
  );
  const requireLatePenaltyClause =
    typeof rawPayment.requireLatePenaltyClause === 'boolean'
      ? rawPayment.requireLatePenaltyClause
      : DEFAULT_PLAYBOOK_POLICY.payment.requireLatePenaltyClause;

  const assignmentTiming = pickFromAllowed<IpAssignmentTiming>(
    rawIp.assignmentTiming,
    IP_ASSIGNMENT_TIMINGS,
    DEFAULT_PLAYBOOK_POLICY.ip.assignmentTiming
  );
  const protectBackgroundIp =
    typeof rawIp.protectBackgroundIp === 'boolean'
      ? rawIp.protectBackgroundIp
      : DEFAULT_PLAYBOOK_POLICY.ip.protectBackgroundIp;
  const protectPersonalProjects =
    typeof rawIp.protectPersonalProjects === 'boolean'
      ? rawIp.protectPersonalProjects
      : DEFAULT_PLAYBOOK_POLICY.ip.protectPersonalProjects;

  const normalized: CustomPlaybookPolicy = {
    presetId: 'custom',
    liability: {
      maxCapMonths,
      requireIndirectDamagesExclusion,
      violationSeverity,
    },
    payment: {
      maxPaymentDays,
      requireDepositPct,
      requireLatePenaltyClause,
    },
    ip: {
      assignmentTiming,
      protectBackgroundIp,
      protectPersonalProjects,
    },
  };

  if (typeof raw.updatedAt === 'string' && raw.updatedAt.trim().length > 0) {
    normalized.updatedAt = raw.updatedAt.trim().slice(0, 40);
  }

  normalized.presetId = detectMatchingPreset(normalized);
  return normalized;
}

export function isDefaultPlaybookPolicy(policy: CustomPlaybookPolicy): boolean {
  return arePoliciesCoreEqual(policy, DEFAULT_PLAYBOOK_POLICY);
}

/**
 * Counts how many individual parameters differ from the default ClauseGuard playbook.
 */
export function countCustomizedPolicyRules(policy: CustomPlaybookPolicy): number {
  let diff = 0;
  if (policy.liability.maxCapMonths !== DEFAULT_PLAYBOOK_POLICY.liability.maxCapMonths) {
    diff += 1;
  }
  if (
    policy.liability.requireIndirectDamagesExclusion !==
    DEFAULT_PLAYBOOK_POLICY.liability.requireIndirectDamagesExclusion
  ) {
    diff += 1;
  }
  if (
    policy.liability.violationSeverity !==
    DEFAULT_PLAYBOOK_POLICY.liability.violationSeverity
  ) {
    diff += 1;
  }
  if (policy.payment.maxPaymentDays !== DEFAULT_PLAYBOOK_POLICY.payment.maxPaymentDays) {
    diff += 1;
  }
  if (
    policy.payment.requireDepositPct !==
    DEFAULT_PLAYBOOK_POLICY.payment.requireDepositPct
  ) {
    diff += 1;
  }
  if (
    policy.payment.requireLatePenaltyClause !==
    DEFAULT_PLAYBOOK_POLICY.payment.requireLatePenaltyClause
  ) {
    diff += 1;
  }
  if (policy.ip.assignmentTiming !== DEFAULT_PLAYBOOK_POLICY.ip.assignmentTiming) {
    diff += 1;
  }
  if (
    policy.ip.protectBackgroundIp !== DEFAULT_PLAYBOOK_POLICY.ip.protectBackgroundIp
  ) {
    diff += 1;
  }
  if (
    policy.ip.protectPersonalProjects !==
    DEFAULT_PLAYBOOK_POLICY.ip.protectPersonalProjects
  ) {
    diff += 1;
  }
  return diff;
}

export function getIpTimingLabel(timing: IpAssignmentTiming, lang: Lang): string {
  const labels: Record<IpAssignmentTiming, Record<Lang, string>> = {
    upon_full_payment: {
      fr: 'Après paiement intégral',
      en: 'Upon full payment',
    },
    milestone_payment: {
      fr: 'Par jalon payé',
      en: 'Per paid milestone',
    },
    upon_delivery: {
      fr: 'À la livraison validée',
      en: 'Upon acceptance',
    },
  };
  return labels[timing][lang];
}

export function summarizePlaybookPolicy(
  policy: CustomPlaybookPolicy,
  lang: Lang
): string[] {
  const capChip =
    lang === 'fr'
      ? `Plafond ≤ ${policy.liability.maxCapMonths} mois`
      : `Cap ≤ ${policy.liability.maxCapMonths} mo`;
  const paymentChip =
    lang === 'fr'
      ? `Paiement ≤ ${policy.payment.maxPaymentDays} j${
          policy.payment.requireDepositPct > 0
            ? ` · Acompte ${policy.payment.requireDepositPct}%`
            : ''
        }`
      : `Net-${policy.payment.maxPaymentDays} max${
          policy.payment.requireDepositPct > 0
            ? ` · ${policy.payment.requireDepositPct}% deposit`
            : ''
        }`;
  const ipChip =
    lang === 'fr'
      ? `PI : ${getIpTimingLabel(policy.ip.assignmentTiming, 'fr')}`
      : `IP: ${getIpTimingLabel(policy.ip.assignmentTiming, 'en')}`;

  return [capChip, paymentChip, ipChip];
}

/**
 * Formats user-configured playbook policy constraints for inclusion in Groq system prompts.
 */
export function formatPlaybookPolicyPromptGuidance(
  policy: CustomPlaybookPolicy | undefined,
  lang: Lang
): string {
  if (!policy) return '';

  if (lang === 'fr') {
    return [
      '',
      'Règles personnalisées du Playbook Studio de l’utilisateur (à appliquer prioritairement) :',
      `- Plafond de responsabilité accepté : maximum ${policy.liability.maxCapMonths} mois d’honoraires. Signaler tout plafond supérieur ou illimité en sévérité "${policy.liability.violationSeverity}".${
        policy.liability.requireIndirectDamagesExclusion
          ? ' Exiger l’exclusion des dommages indirects.'
          : ''
      }`,
      `- Délai de paiement maximal accepté : ${policy.payment.maxPaymentDays} jours. Signaler tout délai supérieur.${
        policy.payment.requireDepositPct > 0
          ? ` Recommander un acompte initial de ${policy.payment.requireDepositPct}% dans les contre-propositions.`
          : ''
      }${
        policy.payment.requireLatePenaltyClause
          ? ' Vérifier la présence de pénalités de retard.'
          : ''
      }`,
      `- Cession de propriété intellectuelle attendue : ${getIpTimingLabel(policy.ip.assignmentTiming, 'fr')}.${
        policy.ip.protectBackgroundIp
          ? ' Préserver impérativement les outils et savoir-faire préexistants (Background IP).'
          : ''
      }${
        policy.ip.protectPersonalProjects
          ? ' Protéger les projets personnels hors temps et matériel professionnels.'
          : ''
      }`,
    ].join('\n');
  }

  return [
    '',
    'User Custom Playbook Studio Policy (enforce as priority benchmarks):',
    `- Maximum acceptable liability cap: ${policy.liability.maxCapMonths} months of fees. Flag uncapped liability or higher caps with severity "${policy.liability.violationSeverity}".${
      policy.liability.requireIndirectDamagesExclusion
        ? ' Require explicit exclusion of indirect/consequential damages.'
        : ''
    }`,
    `- Maximum acceptable payment term: ${policy.payment.maxPaymentDays} days (Net-${policy.payment.maxPaymentDays}). Flag any longer term.${
      policy.payment.requireDepositPct > 0
        ? ` Recommend a ${policy.payment.requireDepositPct}% upfront deposit in redlines.`
        : ''
    }${
      policy.payment.requireLatePenaltyClause
        ? ' Check for statutory late-payment penalties.'
        : ''
    }`,
    `- Required IP transfer timing: ${getIpTimingLabel(policy.ip.assignmentTiming, 'en')}.${
      policy.ip.protectBackgroundIp
        ? ' Strictly preserve pre-existing tools and Background IP.'
        : ''
    }${
      policy.ip.protectPersonalProjects
        ? ' Protect personal side projects developed off-hours on personal equipment.'
        : ''
    }`,
  ].join('\n');
}

/**
 * Extracts explicit payment days from a clause text (e.g. "60 jours", "Net-45", "quatre-vingt-dix jours").
 * Returns the maximum detected day count, or null if none found.
 */
export function extractPaymentDaysFromText(text: string): number | null {
  const numericMatches = Array.from(
    text.matchAll(
      /(?:net[\s-]*|sous\s+|dans\s+un\s+d[ée]lai\s+de\s+|payable[s]?\s+(?:[àa]|sous)\s+|within\s+)?(\d{1,3})\s*(?:jours|j\b|days)?/gi
    )
  );

  let maxDays: number | null = null;
  for (const match of numericMatches) {
    const snippet = match[0];
    const hasPaymentUnit =
      /\bnet\b/i.test(snippet) || /jours?|days?/i.test(snippet);
    if (!hasPaymentUnit) continue;
    const days = Number.parseInt(match[1], 10);
    if (Number.isFinite(days) && days >= 7 && days <= 180) {
      maxDays = maxDays === null ? days : Math.max(maxDays, days);
    }
  }

  const wordPatterns: Array<[RegExp, number]> = [
    [/quatre-vingt-dix\s+jours/i, 90],
    [/soixante\s+jours/i, 60],
    [/quarante-cinq\s+jours/i, 45],
    [/trente\s+jours/i, 30],
    [/quinze\s+jours/i, 15],
    [/ninety\s+days/i, 90],
    [/sixty\s+days/i, 60],
    [/forty-five\s+days/i, 45],
    [/thirty\s+days/i, 30],
  ];

  for (const [pattern, days] of wordPatterns) {
    if (pattern.test(text)) {
      maxDays = maxDays === null ? days : Math.max(maxDays, days);
    }
  }

  return maxDays;
}

/**
 * Extracts explicit liability cap months from a clause text (e.g., "plafonnée à 24 mois", "capped at 18 months").
 */
export function extractLiabilityCapMonthsFromText(text: string): number | null {
  const regex =
    /(?:plafonn[ée]e?\s+[àa]|limit[ée]e?\s+[àa]|capped\s+at|limited\s+to)[\s\S]{0,60}?(\d{1,2})\s*(?:mois|months)/i;
  const match = text.match(regex);
  if (!match) return null;
  const months = Number.parseInt(match[1], 10);
  return Number.isFinite(months) && months > 0 ? months : null;
}

/**
 * Builds customized localized redline wording for the 3 configurable Playbook Studio pillars.
 */
export function buildCustomizedLiabilityRedline(
  policy: CustomPlaybookPolicy,
  lang: Lang
): string {
  const months = policy.liability.maxCapMonths;
  if (lang === 'fr') {
    const base = `La responsabilité globale et cumulée du Prestataire au titre du présent contrat, tous faits générateurs confondus, est strictement plafonnée au montant total HT effectivement encaissé par le Prestataire au cours des ${months} derniers mois.`;
    return policy.liability.requireIndirectDamagesExclusion
      ? `${base} Sont expressément exclus les dommages indirects, pertes de chiffre d’affaires, pertes de données ou préjudices commerciaux.`
      : base;
  }

  const base = `The Contractor’s aggregate cumulative liability under this Agreement shall be strictly capped at the total fees actually paid by the Client during the preceding ${months} months.`;
  return policy.liability.requireIndirectDamagesExclusion
    ? `${base} Neither party shall be liable for indirect, incidental, or consequential damages, including loss of revenue or data.`
    : base;
}

export function buildCustomizedPaymentRedline(
  policy: CustomPlaybookPolicy,
  lang: Lang
): string {
  const days = policy.payment.maxPaymentDays;
  const deposit = policy.payment.requireDepositPct;
  const latePenalties = policy.payment.requireLatePenaltyClause;

  if (lang === 'fr') {
    const parts: string[] = [];
    if (deposit > 0) {
      parts.push(`Un acompte de ${deposit} % est exigible à la signature.`);
    }
    parts.push(
      `Les factures intermédiaires et de solde sont payables par virement bancaire sous ${days} jours calendaires à compter de la date d’émission.`
    );
    if (latePenalties) {
      parts.push(
        'Tout retard entraîne de plein droit des pénalités égales à 3 fois le taux d’intérêt légal et l’indemnité forfaitaire de recouvrement de 40 €.'
      );
    }
    return parts.join(' ');
  }

  const parts: string[] = [];
  if (deposit > 0) {
    parts.push(`A ${deposit}% deposit is due upon signature.`);
  }
  parts.push(
    `All subsequent invoices are payable within ${days} calendar days from invoice date.`
  );
  if (latePenalties) {
    parts.push('Statutory late-payment interest shall accrue automatically on overdue amounts.');
  }
  return parts.join(' ');
}

export function buildCustomizedIpRedline(
  policy: CustomPlaybookPolicy,
  lang: Lang
): string {
  const timing = policy.ip.assignmentTiming;
  const bg = policy.ip.protectBackgroundIp;

  if (lang === 'fr') {
    let transferClause: string;
    if (timing === 'milestone_payment') {
      transferClause =
        'La cession des droits patrimoniaux de propriété intellectuelle sur chaque livrable n’interviendra qu’au fur et à mesure de l’encaissement effectif du jalon de paiement correspondant.';
    } else if (timing === 'upon_delivery') {
      transferClause =
        'La cession des droits patrimoniaux de propriété intellectuelle sur les livrables spécifiquement développés pour le Client interviendra à la recette écrite de chaque livrable, sous réserve de paiement des factures échues.';
    } else {
      transferClause =
        'La cession des droits patrimoniaux de propriété intellectuelle sur les livrables spécifiquement développés pour le Client n’interviendra qu’à compter du parfait et intégral encaissement des sommes dues au Prestataire.';
    }

    return bg
      ? `${transferClause} Les outils, briques génériques et savoir-faire préexistants du Prestataire demeurent sa propriété exclusive.`
      : transferClause;
  }

  let transferClause: string;
  if (timing === 'milestone_payment') {
    transferClause =
      'Assignment of intellectual property rights in each custom deliverable shall take effect pro-rata only upon cleared payment of the corresponding milestone invoice.';
  } else if (timing === 'upon_delivery') {
    transferClause =
      'Assignment of intellectual property rights in the custom deliverables shall take effect upon Client’s written acceptance of each deliverable, subject to timely payment of due invoices.';
  } else {
    transferClause =
      'Assignment of intellectual property rights in the custom deliverables shall take effect solely upon full and cleared payment of all undisputed fees due to the Contractor.';
  }

  return bg
    ? `${transferClause} Contractor retains sole ownership of all pre-existing tools, libraries, and generic methodologies.`
    : transferClause;
}
