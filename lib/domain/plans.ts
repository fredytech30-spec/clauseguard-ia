import type {
  BillingCadence,
  CurrencyCode,
  Lang,
  PlanId,
  PricingPlan,
} from './types';

/**
 * Single Source of Truth for ClauseGuard EUR pricing, audit credit packs,
 * and deterministic currency formatting.
 */
export const PRICING_CURRENCY: CurrencyCode = 'EUR';
export const DEFAULT_STARTER_CREDITS = 3;
export const DEMO_TOP_UP_CREDITS = 5;

export const PRICING_PLANS: readonly PricingPlan[] = [
  {
    id: 'pay-per-audit',
    currency: 'EUR',
    priceCents: 900,
    credits: 1,
    cadence: 'one_time',
    highlight: false,
    badgeTag: 'STRIPE',
    copy: {
      fr: {
        name: 'À l’acte',
        unitLabel: '1 crédit d’audit',
        cadenceLabel: 'contrat',
        description:
          'Idéal pour vérifier un bail, un contrat de prestation ou une offre d’emploi ponctuelle.',
        features: [
          'Audit complet + score de risque',
          'Citations vérifiées mot-pour-mot',
          'Email de négociation & redlines',
          'Export PDF & mode Zéro Rétention',
        ],
        ctaLabel: 'Choisir 1 crédit',
        billingCtaLabel: 'Acheter 1 crédit (9 €)',
      },
      en: {
        name: 'Pay-per-Audit',
        unitLabel: '1 audit credit',
        cadenceLabel: 'contract',
        description:
          'Ideal for reviewing a lease, freelance agreement, or job offer before signing.',
        features: [
          'Full audit + risk score breakdown',
          'Word-for-word verified citations',
          'Negotiation email & redlines',
          'Printable PDF & Zero-Retention mode',
        ],
        ctaLabel: 'Get 1 credit',
        billingCtaLabel: 'Buy 1 credit (€9)',
      },
    },
  },
  {
    id: 'freelance-pack',
    currency: 'EUR',
    priceCents: 2900,
    credits: 5,
    cadence: 'one_time',
    highlight: true,
    badgeTag: 'POPULAR',
    copy: {
      fr: {
        name: 'Pack Freelance',
        unitLabel: '5 crédits d’audit',
        cadenceLabel: 'pack',
        badgeLabel: 'Populaire',
        description:
          'Pour les indépendants et consultants signant plusieurs contrats par trimestre.',
        features: [
          '5 audits complets (5,80 € / audit)',
          '3 tons de négociation + redlines',
          'Mode Zéro Rétention & masquage PII',
          'Export PDF & coffre-fort local',
        ],
        ctaLabel: 'Choisir le Pack',
        billingCtaLabel: 'Activer le Pack (+5 crédits)',
      },
      en: {
        name: 'Freelance Pack',
        unitLabel: '5 audit credits',
        cadenceLabel: 'pack',
        badgeLabel: 'Popular',
        description:
          'Built for independent consultants reviewing client MSAs every quarter.',
        features: [
          '5 full audits (€5.80 / audit)',
          '3 negotiation tones + redlines',
          'Zero-Retention & PII redaction',
          'Printable report & local vault',
        ],
        ctaLabel: 'Choose Pack',
        billingCtaLabel: 'Activate Pack (+5 credits)',
      },
    },
  },
  {
    id: 'studio-pro',
    currency: 'EUR',
    priceCents: 4900,
    credits: 20,
    cadence: 'monthly',
    highlight: false,
    badgeTag: 'TEAM',
    copy: {
      fr: {
        name: 'Cabinet / Pro',
        unitLabel: '20 crédits / mois',
        cadenceLabel: 'mois',
        description:
          'Pour les studios, agences et directions opérationnelles gérant de forts volumes.',
        features: [
          '20 audits mensuels multi-rôles (2,45 € / audit)',
          'Priorité d’analyse & playbooks avancés',
          'Purge cryptographique locale en 1 clic',
          'Politique Zéro Rétention forcée',
        ],
        ctaLabel: 'Passer Pro',
        billingCtaLabel: 'Activer Pro (+20 crédits)',
      },
      en: {
        name: 'Studio / Pro',
        unitLabel: '20 credits / month',
        cadenceLabel: 'mo',
        description:
          'For agencies, founders, and operations teams handling recurring deals.',
        features: [
          '20 monthly multi-role audits (€2.45 / audit)',
          'Priority engine & full playbooks',
          'One-click local vault purge controls',
          'Enforced Zero-Retention policy',
        ],
        ctaLabel: 'Go Pro',
        billingCtaLabel: 'Activate Pro (+20 credits)',
      },
    },
  },
] as const;

export interface LocalizedPlanView {
  id: PlanId;
  currency: CurrencyCode;
  priceCents: number;
  priceFormatted: string;
  unitPriceCents: number;
  unitPriceFormatted: string;
  savingsPercent: number;
  credits: number;
  cadence: BillingCadence;
  highlight: boolean;
  badgeTag: string;
  badgeLabel?: string;
  name: string;
  unitLabel: string;
  cadenceLabel: string;
  description: string;
  features: readonly string[];
  ctaLabel: string;
  billingCtaLabel: string;
}

/**
 * Formats an integer amount in Euro cents using deterministic FR (`9 €`, `5,80 €`)
 * or EN (`€9`, `€5.80`) typography without locale-dependent whitespace drift.
 */
export function formatEurPrice(
  priceCents: number,
  lang: Lang,
  options?: { forceDecimals?: boolean }
): string {
  const safeCents = Number.isFinite(priceCents) ? Math.round(priceCents) : 0;
  const isNegative = safeCents < 0;
  const absCents = Math.abs(safeCents);
  const wholeEuros = Math.floor(absCents / 100);
  const remainderCents = absCents % 100;
  const showDecimals = Boolean(options?.forceDecimals) || remainderCents !== 0;

  const wholeFormatted = wholeEuros
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'fr' ? ' ' : ',');

  const decimalPart = showDecimals
    ? `${lang === 'fr' ? ',' : '.'}${String(remainderCents).padStart(2, '0')}`
    : '';

  const sign = isNegative ? '-' : '';
  return lang === 'fr'
    ? `${sign}${wholeFormatted}${decimalPart} €`
    : `${sign}€${wholeFormatted}${decimalPart}`;
}

/** Computes integer minor-unit cost per audit credit for a pricing plan. */
export function getUnitAuditPriceCents(plan: PricingPlan): number {
  if (plan.credits <= 0) {
    throw new RangeError(`Plan "${plan.id}" must grant a positive number of credits.`);
  }
  return Math.round(plan.priceCents / plan.credits);
}

/** Computes percentage savings per audit relative to the baseline plan. */
export function getPlanSavingsPercent(
  plan: PricingPlan,
  baselinePlan: PricingPlan = PRICING_PLANS[0]
): number {
  const baselineUnit = getUnitAuditPriceCents(baselinePlan);
  const planUnit = getUnitAuditPriceCents(plan);
  if (baselineUnit <= 0 || planUnit >= baselineUnit) {
    return 0;
  }
  return Math.round(((baselineUnit - planUnit) / baselineUnit) * 100);
}

export function findPlanById(id: string): PricingPlan | undefined {
  return PRICING_PLANS.find((plan) => plan.id === id);
}

export function getPlanById(id: PlanId): PricingPlan {
  const match = findPlanById(id);
  if (!match) {
    throw new Error(`Unknown ClauseGuard pricing plan: "${id}"`);
  }
  return match;
}

export function getLocalizedPlanView(plan: PricingPlan, lang: Lang): LocalizedPlanView {
  const copy = plan.copy[lang];
  const unitPriceCents = getUnitAuditPriceCents(plan);
  return {
    id: plan.id,
    currency: plan.currency,
    priceCents: plan.priceCents,
    priceFormatted: formatEurPrice(plan.priceCents, lang),
    unitPriceCents,
    unitPriceFormatted: formatEurPrice(unitPriceCents, lang, { forceDecimals: true }),
    savingsPercent: getPlanSavingsPercent(plan),
    credits: plan.credits,
    cadence: plan.cadence,
    highlight: plan.highlight,
    badgeTag: plan.badgeTag,
    badgeLabel: copy.badgeLabel,
    name: copy.name,
    unitLabel: copy.unitLabel,
    cadenceLabel: copy.cadenceLabel,
    description: copy.description,
    features: copy.features,
    ctaLabel: copy.ctaLabel,
    billingCtaLabel: copy.billingCtaLabel,
  };
}

export function getLocalizedPricingPlans(lang: Lang): LocalizedPlanView[] {
  return PRICING_PLANS.map((plan) => getLocalizedPlanView(plan, lang));
}

export function calculateDemoTopUpCredits(
  currentCredits: number,
  addedCredits: number
): number {
  const safeCurrent =
    Number.isFinite(currentCredits) && currentCredits > 0
      ? Math.floor(currentCredits)
      : 0;
  const safeAdded =
    Number.isFinite(addedCredits) && addedCredits > 0
      ? Math.floor(addedCredits)
      : 0;
  return safeCurrent + safeAdded;
}
