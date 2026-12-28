/**
 * Pure ClauseGuard domain contracts and runtime type guards.
 * Zero React, DOM, or HTTP framework coupling.
 */

export const CONTRACT_ROLES = ['freelancer', 'tenant', 'client', 'employee'] as const;
export type ContractRole = (typeof CONTRACT_ROLES)[number];

export const CONTRACT_TYPES = ['freelance', 'lease', 'employment', 'nda'] as const;
export type ContractType = (typeof CONTRACT_TYPES)[number];

export const RISK_SEVERITIES = ['CRITICAL', 'MEDIUM', 'INFO'] as const;
export type RiskSeverity = (typeof RISK_SEVERITIES)[number];

export const RISK_CATEGORIES = [
  'ip',
  'liability',
  'payment',
  'termination',
  'confidentiality',
  'compliance',
] as const;
export type RiskCategory = (typeof RISK_CATEGORIES)[number];

export const NEGOTIATION_TONES = ['diplomatic', 'firm', 'legal'] as const;
export type NegotiationTone = (typeof NEGOTIATION_TONES)[number];

export const SUPPORTED_LANGS = ['fr', 'en'] as const;
export type Lang = (typeof SUPPORTED_LANGS)[number];

export type ActiveTab = 'landing' | 'upload' | 'audit' | 'negotiate' | 'vault';
export type VaultSection = 'vault' | 'playbook' | 'privacy' | 'billing';

export type PlaybookPolicyPresetId =
  | 'protective_freelance'
  | 'balanced_standard'
  | 'strict_enterprise'
  | 'custom';

export const LIABILITY_CAP_MONTHS_OPTIONS = [3, 6, 12, 24] as const;
export type LiabilityCapMonths = (typeof LIABILITY_CAP_MONTHS_OPTIONS)[number];

export const PAYMENT_TERMS_DAYS_OPTIONS = [15, 30, 45, 60] as const;
export type PaymentTermsDays = (typeof PAYMENT_TERMS_DAYS_OPTIONS)[number];

export const DEPOSIT_REQUIREMENT_OPTIONS = [0, 20, 30, 50] as const;
export type DepositRequirementPct = (typeof DEPOSIT_REQUIREMENT_OPTIONS)[number];

export const IP_ASSIGNMENT_TIMINGS = [
  'upon_full_payment',
  'milestone_payment',
  'upon_delivery',
] as const;
export type IpAssignmentTiming = (typeof IP_ASSIGNMENT_TIMINGS)[number];

export interface CustomPlaybookPolicy {
  presetId: PlaybookPolicyPresetId;
  liability: {
    maxCapMonths: LiabilityCapMonths;
    requireIndirectDamagesExclusion: boolean;
    violationSeverity: Extract<RiskSeverity, 'CRITICAL' | 'MEDIUM'>;
  };
  payment: {
    maxPaymentDays: PaymentTermsDays;
    requireDepositPct: DepositRequirementPct;
    requireLatePenaltyClause: boolean;
  };
  ip: {
    assignmentTiming: IpAssignmentTiming;
    protectBackgroundIp: boolean;
    protectPersonalProjects: boolean;
  };
  updatedAt?: string;
}

export type CurrencyCode = 'EUR';
export type PlanId = 'pay-per-audit' | 'freelance-pack' | 'studio-pro';
export type BillingCadence = 'one_time' | 'monthly';

export interface ClauseParagraph {
  page: number;
  paragraph: number;
  text: string;
}

export interface RiskFinding {
  id: string;
  severity: RiskSeverity;
  category?: RiskCategory;
  title: string;
  articleRef: string;
  page: number;
  paragraph: number;
  exactQuote: string;
  verifiedQuote: boolean;
  plainImpact: string;
  financialExposure: string;
  suggestedRedline: string;
  isMissingClause?: boolean;
}

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface CategoryRiskBreakdown {
  category: RiskCategory;
  weight: number;
  weightSharePct: number;
  score: number;
  contributionPoints: number;
  contributionSharePct: number;
  findingCount: number;
  criticalCount: number;
  mediumCount: number;
  infoCount: number;
  findingIds: string[];
  topDriverTitle: string | null;
}

export interface FindingScoreContribution {
  findingId: string;
  title: string;
  category: RiskCategory;
  severity: RiskSeverity;
  basePoints: number;
  categoryWeight: number;
  diminishingFactor: number;
  weightedPoints: number;
}

export interface RiskScoreBreakdown {
  methodologyVersion: string;
  overallScore: number;
  baselineScore: number;
  rawPenaltyPoints: number;
  clamped: boolean;
  riskLevel: RiskLevel;
  categories: CategoryRiskBreakdown[];
  topDrivers: FindingScoreContribution[];
}

export interface AuditReport {
  id: string;
  fileName: string;
  contractType: ContractType;
  userRole: ContractRole;
  riskScore: number;
  riskBreakdown?: RiskScoreBreakdown;
  appliedPolicy?: CustomPlaybookPolicy;
  summaryPoints: string[];
  financialHeadline: string;
  paragraphs: ClauseParagraph[];
  findings: RiskFinding[];
  zeroRetention: boolean;
  piiRedactedCount: number;
  analyzedAt: string;
  mode: 'ai' | 'deterministic';
}

export interface NegotiationEmail {
  subject: string;
  body: string;
  tone: NegotiationTone;
}

export interface AnalyzeContractInput {
  text: string;
  fileName: string;
  role: ContractRole;
  contractType?: ContractType;
  zeroRetention: boolean;
  redactPii: boolean;
  lang: Lang;
  playbookPolicy?: CustomPlaybookPolicy;
}

export interface NegotiationRequestInput {
  report: AuditReport;
  selectedFindingIds: string[];
  tone: NegotiationTone;
  lang: Lang;
}

export const AUDIT_STREAM_EVENT_TYPES = [
  'pii_redacted',
  'segmented',
  'finding_detected',
  'citations_verified',
  'report_ready',
] as const;
export type AuditStreamEventType = (typeof AUDIT_STREAM_EVENT_TYPES)[number];

export interface PiiRedactedStreamEvent {
  type: 'pii_redacted';
  redactedCount: number;
  redactPii: boolean;
  zeroRetention: boolean;
  timestamp: string;
}

export interface SegmentedStreamEvent {
  type: 'segmented';
  contractType: ContractType;
  paragraphCount: number;
  pageCount: number;
  timestamp: string;
}

export interface FindingDetectedStreamEvent {
  type: 'finding_detected';
  finding: RiskFinding;
  index: number;
  source: 'ai' | 'deterministic';
  timestamp: string;
}

export interface CitationsVerifiedStreamEvent {
  type: 'citations_verified';
  totalFindings: number;
  verifiedCount: number;
  missingClauseCount: number;
  mode: 'ai' | 'deterministic';
  riskScore: number;
  timestamp: string;
}

export interface ReportReadyStreamEvent {
  type: 'report_ready';
  report: AuditReport;
  timestamp: string;
}

export type AuditStreamEvent =
  | PiiRedactedStreamEvent
  | SegmentedStreamEvent
  | FindingDetectedStreamEvent
  | CitationsVerifiedStreamEvent
  | ReportReadyStreamEvent;

export interface PlanLocalizedCopy {
  name: string;
  unitLabel: string;
  cadenceLabel: string;
  description: string;
  features: readonly string[];
  ctaLabel: string;
  billingCtaLabel: string;
  badgeLabel?: string;
}

export interface PricingPlan {
  id: PlanId;
  currency: CurrencyCode;
  /** Integer minor units (Euro cents), e.g. 900 = 9 EUR. */
  priceCents: number;
  credits: number;
  cadence: BillingCadence;
  highlight: boolean;
  badgeTag: string;
  copy: Record<Lang, PlanLocalizedCopy>;
}

const ROLE_SET: ReadonlySet<string> = new Set(CONTRACT_ROLES);
const CONTRACT_TYPE_SET: ReadonlySet<string> = new Set(CONTRACT_TYPES);
const RISK_CATEGORY_SET: ReadonlySet<string> = new Set(RISK_CATEGORIES);
const NEGOTIATION_TONE_SET: ReadonlySet<string> = new Set(NEGOTIATION_TONES);
const LANG_SET: ReadonlySet<string> = new Set(SUPPORTED_LANGS);

export function isContractRole(value: unknown): value is ContractRole {
  return typeof value === 'string' && ROLE_SET.has(value);
}

export function isContractType(value: unknown): value is ContractType {
  return typeof value === 'string' && CONTRACT_TYPE_SET.has(value);
}

export function isRiskCategory(value: unknown): value is RiskCategory {
  return typeof value === 'string' && RISK_CATEGORY_SET.has(value);
}

export function isNegotiationTone(value: unknown): value is NegotiationTone {
  return typeof value === 'string' && NEGOTIATION_TONE_SET.has(value);
}

export function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && LANG_SET.has(value);
}
