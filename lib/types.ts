export type ContractRole = 'freelancer' | 'tenant' | 'client' | 'employee';

export type ContractType = 'freelance' | 'lease' | 'employment' | 'nda';

export type RiskSeverity = 'CRITICAL' | 'MEDIUM' | 'INFO';

export type NegotiationTone = 'diplomatic' | 'firm' | 'legal';

export type Lang = 'fr' | 'en';

export interface ClauseParagraph {
  page: number;
  paragraph: number;
  text: string;
}

export interface RiskFinding {
  id: string;
  severity: RiskSeverity;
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

export interface AuditReport {
  id: string;
  fileName: string;
  contractType: ContractType;
  userRole: ContractRole;
  riskScore: number;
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
