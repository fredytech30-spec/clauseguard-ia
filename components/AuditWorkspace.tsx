'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Crosshair,
  EyeOff,
  FileText,
  Lock,
  Printer,
  Scale,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  AuditReport,
  ContractRole,
  ContractType,
  Lang,
  RiskFinding,
  RiskSeverity,
} from '@/lib/types';

interface AuditWorkspaceProps {
  lang: Lang;
  report: AuditReport;
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onBack: () => void;
  onOpenNegotiate: () => void;
}

type FilterTab = 'ALL' | RiskSeverity;
type MobileTab = 'analysis' | 'document';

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

function getScoreMeta(score: number, lang: Lang) {
  if (score >= 70) {
    return {
      stroke: '#DC2626',
      bg: '#FEF2F2',
      text: '#DC2626',
      border: '#FECACA',
      label: lang === 'fr' ? 'Risque élevé' : 'High Risk',
    };
  }
  if (score >= 40) {
    return {
      stroke: '#D97706',
      bg: '#FFFBEB',
      text: '#D97706',
      border: '#FDE68A',
      label: lang === 'fr' ? 'Risque modéré' : 'Moderate Risk',
    };
  }
  return {
    stroke: '#15803D',
    bg: '#F0FDF4',
    text: '#15803D',
    border: '#BBF7D0',
    label: lang === 'fr' ? 'Risque maîtrisé' : 'Low Risk',
  };
}

function getSeverityStyle(severity: RiskSeverity) {
  switch (severity) {
    case 'CRITICAL':
      return {
        badgeBg: 'bg-[#FEF2F2]',
        badgeText: 'text-[#DC2626]',
        badgeBorder: 'border-[#FECACA]',
        highlightBg: 'bg-[#FEF2F2]',
        highlightBorder: 'border-[#DC2626]',
        barColor: 'bg-[#DC2626]',
        icon: AlertOctagon,
      };
    case 'MEDIUM':
      return {
        badgeBg: 'bg-[#FFFBEB]',
        badgeText: 'text-[#D97706]',
        badgeBorder: 'border-[#FDE68A]',
        highlightBg: 'bg-[#FFFBEB]',
        highlightBorder: 'border-[#D97706]',
        barColor: 'bg-[#D97706]',
        icon: AlertTriangle,
      };
    case 'INFO':
      return {
        badgeBg: 'bg-[#F0FDF4]',
        badgeText: 'text-[#15803D]',
        badgeBorder: 'border-[#BBF7D0]',
        highlightBg: 'bg-[#F0FDF4]',
        highlightBorder: 'border-[#15803D]',
        barColor: 'bg-[#15803D]',
        icon: CheckCircle2,
      };
  }
}

function renderHighlightedParagraph(
  text: string,
  findings: RiskFinding[],
  activeFindingId: string | null,
  onSelectFinding: (finding: RiskFinding) => void
) {
  if (findings.length === 0) {
    return <span>{text}</span>;
  }

  // Pick the highest-priority finding whose exactQuote is found in text, or highlight the full paragraph for the primary finding
  const sorted = [...findings].sort((a, b) => {
    const order: Record<RiskSeverity, number> = { CRITICAL: 0, MEDIUM: 1, INFO: 2 };
    return order[a.severity] - order[b.severity];
  });

  const primary = sorted[0];
  const quote = primary.exactQuote?.trim();

  if (quote && quote.length > 6) {
    const lowerText = text.toLowerCase();
    const lowerQuote = quote.toLowerCase();
    const matchIndex = lowerText.indexOf(lowerQuote);

    if (matchIndex !== -1) {
      const before = text.slice(0, matchIndex);
      const matched = text.slice(matchIndex, matchIndex + quote.length);
      const after = text.slice(matchIndex + quote.length);
      const style = getSeverityStyle(primary.severity);
      const isActive = activeFindingId === primary.id;

      return (
        <>
          {before}
          <mark
            role="button"
            tabIndex={0}
            onClick={() => onSelectFinding(primary)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectFinding(primary);
              }
            }}
            className={`cursor-pointer rounded-sm border-b-2 px-1 py-0.5 text-[#0F172A] transition-all ${style.highlightBg} ${style.highlightBorder} ${
              isActive ? 'ring-2 ring-[#0F172A] ring-offset-1' : 'hover:brightness-95'
            }`}
          >
            {matched}
          </mark>
          {after}
        </>
      );
    }
  }

  const style = getSeverityStyle(primary.severity);
  const isActive = activeFindingId === primary.id;
  return (
    <mark
      role="button"
      tabIndex={0}
      onClick={() => onSelectFinding(primary)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectFinding(primary);
        }
      }}
      className={`cursor-pointer rounded-sm border-b-2 px-1 py-0.5 text-[#0F172A] transition-all ${style.highlightBg} ${style.highlightBorder} ${
        isActive ? 'ring-2 ring-[#0F172A] ring-offset-1' : 'hover:brightness-95'
      }`}
    >
      {text}
    </mark>
  );
}

export function AuditWorkspace({
  lang,
  report,
  selectedIds,
  onToggleSelect,
  onBack,
  onOpenNegotiate,
}: AuditWorkspaceProps) {
  const [activeFilter, setActiveFilter] = useState<FilterTab>('ALL');
  const [mobileTab, setMobileTab] = useState<MobileTab>('analysis');
  const [activeFindingId, setActiveFindingId] = useState<string | null>(
    report.findings[0]?.id ?? null
  );

  const paragraphRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const counts = useMemo(() => {
    let critical = 0;
    let medium = 0;
    let info = 0;
    for (const f of report.findings) {
      if (f.severity === 'CRITICAL') critical += 1;
      else if (f.severity === 'MEDIUM') medium += 1;
      else info += 1;
    }
    return {
      all: report.findings.length,
      critical,
      medium,
      info,
    };
  }, [report.findings]);

  const findingsByParagraphKey = useMemo(() => {
    const map = new Map<string, RiskFinding[]>();
    for (const f of report.findings) {
      const key = `${f.page}-${f.paragraph}`;
      const list = map.get(key) ?? [];
      list.push(f);
      map.set(key, list);
    }
    return map;
  }, [report.findings]);

  const filteredFindings = useMemo(() => {
    if (activeFilter === 'ALL') return report.findings;
    return report.findings.filter((f) => f.severity === activeFilter);
  }, [report.findings, activeFilter]);

  const scoreMeta = getScoreMeta(report.riskScore, lang);
  const clampedScore = Math.max(0, Math.min(100, Math.round(report.riskScore)));
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clampedScore / 100) * circumference;

  const handleLocateInDocument = (finding: RiskFinding) => {
    setActiveFindingId(finding.id);
    setMobileTab('document');
    const key = `${finding.page}-${finding.paragraph}`;
    requestAnimationFrame(() => {
      const el = paragraphRefs.current[key];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  };

  const handleJumpToCard = (finding: RiskFinding) => {
    setActiveFindingId(finding.id);
    if (activeFilter !== 'ALL' && activeFilter !== finding.severity) {
      setActiveFilter('ALL');
    }
    setMobileTab('analysis');
    requestAnimationFrame(() => {
      const el = cardRefs.current[finding.id];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  };

  const formattedDate = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(report.analyzedAt));
    } catch {
      return report.analyzedAt;
    }
  }, [report.analyzedAt, lang]);

  const severityLabel = (sev: RiskSeverity) => {
    if (lang === 'fr') {
      if (sev === 'CRITICAL') return 'Critique';
      if (sev === 'MEDIUM') return 'Vigilance';
      return 'Conforme';
    }
    if (sev === 'CRITICAL') return 'Critical';
    if (sev === 'MEDIUM') return 'Caution';
    return 'Compliant';
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAF9] text-[#0F172A]">
      {/* Fixed Editorial Header */}
      <header className="sticky top-0 z-30 border-b border-[#E7E5E4] bg-[#FFFFFF]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Left: Back + Document Title + Role */}
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="print:hidden inline-flex h-8 items-center gap-1.5 rounded-md border border-[#E7E5E4] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#0F172A] transition-colors hover:bg-[#F4F3EF]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{lang === 'fr' ? 'Retour' : 'Back'}</span>
            </button>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-sm font-semibold tracking-tight text-[#0F172A] sm:text-base">
                  {report.fileName}
                </h1>
                <span className="inline-flex items-center rounded-md border border-[#E7E5E4] bg-[#F4F3EF] px-2 py-0.5 text-[11px] font-medium text-[#0F172A]">
                  {ROLE_LABELS[lang][report.userRole]}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#57534E]">
                <span>{CONTRACT_TYPE_LABELS[lang][report.contractType]}</span>
                <span>·</span>
                <span className="tabular-nums">{formattedDate}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-[#0F172A]">
                  <Sparkles className="h-3 w-3 text-[#57534E]" />
                  {report.mode === 'ai'
                    ? lang === 'fr'
                      ? 'Audit IA'
                      : 'AI Audit'
                    : lang === 'fr'
                      ? 'Moteur Déterministe'
                      : 'Deterministic Engine'}
                </span>
              </div>
            </div>
          </div>

          {/* Right: Security Badges + Print + Primary Negotiate CTA */}
          <div className="flex flex-wrap items-center gap-2">
            {report.zeroRetention && (
              <span
                title={
                  lang === 'fr'
                    ? 'Aucune donnée conservée sur serveur'
                    : 'No document retained on server'
                }
                className="hidden items-center gap-1 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-1 text-[11px] font-medium text-[#15803D] xl:inline-flex"
              >
                <Lock className="h-3 w-3" />
                {lang === 'fr' ? 'Zéro Rétention' : 'Zero-Retention'}
              </span>
            )}

            <span className="hidden items-center gap-1 rounded-md border border-[#E7E5E4] bg-[#FAFAF9] px-2 py-1 text-[11px] font-medium text-[#57534E] tabular-nums md:inline-flex">
              <EyeOff className="h-3 w-3 text-[#0F172A]" />
              {report.piiRedactedCount}{' '}
              {lang === 'fr' ? 'PII masquées' : 'PII redacted'}
            </span>

            <button
              type="button"
              onClick={() => window.print()}
              className="print:hidden inline-flex h-8 items-center gap-1.5 rounded-md border border-[#E7E5E4] bg-[#FFFFFF] px-3 text-xs font-medium text-[#0F172A] transition-colors hover:bg-[#F4F3EF]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {lang === 'fr' ? 'Exporter PDF' : 'Export PDF'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenNegotiate}
              className="print:hidden hidden h-8 items-center gap-2 rounded-md bg-[#0F172A] px-3.5 text-xs font-medium text-[#FFFFFF] transition-colors hover:bg-[#1E293B] lg:inline-flex"
            >
              <Scale className="h-3.5 w-3.5" />
              <span className="tabular-nums">
                {lang === 'fr'
                  ? `Négocier (${selectedIds.length} ${selectedIds.length > 1 ? 'clauses' : 'clause'})`
                  : `Negotiate (${selectedIds.length} ${selectedIds.length === 1 ? 'clause' : 'clauses'})`}
              </span>
            </button>
          </div>
        </div>

        {/* Mobile Tab Switcher */}
        <div className="print:hidden flex border-t border-[#E7E5E4] bg-[#FAFAF9] lg:hidden">
          <button
            type="button"
            onClick={() => setMobileTab('analysis')}
            className={`flex-1 py-2.5 text-center text-xs font-semibold transition-colors ${
              mobileTab === 'analysis'
                ? 'border-b-2 border-[#0F172A] bg-[#FFFFFF] text-[#0F172A]'
                : 'text-[#57534E]'
            }`}
          >
            {lang === 'fr' ? `Analyse (${counts.all})` : `Analysis (${counts.all})`}
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('document')}
            className={`flex-1 py-2.5 text-center text-xs font-semibold transition-colors ${
              mobileTab === 'document'
                ? 'border-b-2 border-[#0F172A] bg-[#FFFFFF] text-[#0F172A]'
                : 'text-[#57534E]'
            }`}
          >
            {lang === 'fr'
              ? `Document (${report.paragraphs.length} §)`
              : `Document (${report.paragraphs.length} §)`}
          </button>
        </div>
      </header>

      {/* Main Split-Screen Workspace: 55% Document / 45% Audit Panel on Desktop */}
      <main className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 lg:grid-cols-[55%_45%]">
        {/* LEFT PANEL (55%): Indexed Document Viewer */}
        <section
          aria-label={lang === 'fr' ? 'Document contractuel indexé' : 'Indexed contract document'}
          className={`${
            mobileTab === 'document' ? 'block' : 'hidden'
          } border-r border-[#E7E5E4] bg-[#F4F3EF] p-4 sm:p-6 lg:block lg:h-[calc(100vh-105px)] lg:overflow-y-auto`}
        >
          <div className="mx-auto max-w-3xl rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] shadow-sm">
            {/* Paper Sheet Header */}
            <div className="flex items-center justify-between border-b border-[#E7E5E4] px-6 py-4">
              <div className="flex items-center gap-2.5">
                <FileText className="h-4 w-4 text-[#57534E]" />
                <span className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
                  {lang === 'fr' ? 'Texte source indexé' : 'Indexed Source Document'}
                </span>
              </div>
              <span className="font-mono text-xs text-[#57534E] tabular-nums">
                {report.paragraphs.length}{' '}
                {lang === 'fr' ? 'paragraphes' : 'paragraphs'}
              </span>
            </div>

            {/* Paper Body */}
            <div className="divide-y divide-[#F4F3EF] px-6 py-5 sm:px-8">
              {report.paragraphs.map((p, idx) => {
                const key = `${p.page}-${p.paragraph}`;
                const paraFindings = findingsByParagraphKey.get(key) ?? [];
                const isNewPage = idx === 0 || report.paragraphs[idx - 1].page !== p.page;
                const isTargeted = paraFindings.some((f) => f.id === activeFindingId);

                return (
                  <div
                    key={key}
                    ref={(el) => {
                      paragraphRefs.current[key] = el;
                    }}
                    className={`py-3.5 transition-colors first:pt-1 last:pb-1 ${
                      isTargeted ? 'rounded-md bg-[#FAFAF9] px-2.5 -mx-2.5' : ''
                    }`}
                  >
                    {isNewPage && (
                      <div className="mb-3 flex items-center gap-2">
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#78716C]">
                          {lang === 'fr' ? `Page ${p.page}` : `Page ${p.page}`}
                        </span>
                        <div className="h-px flex-1 bg-[#E7E5E4]" />
                      </div>
                    )}

                    <div className="flex items-start gap-3.5">
                      <span className="mt-1 w-9 shrink-0 select-none font-mono text-[11px] text-[#78716C] tabular-nums">
                        §{p.paragraph}
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="text-[13.5px] leading-[1.7] text-[#1E293B]">
                          {renderHighlightedParagraph(
                            p.text,
                            paraFindings,
                            activeFindingId,
                            handleJumpToCard
                          )}
                        </p>

                        {paraFindings.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {paraFindings.map((f) => {
                              const st = getSeverityStyle(f.severity);
                              return (
                                <button
                                  key={f.id}
                                  type="button"
                                  onClick={() => handleJumpToCard(f)}
                                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-80 ${st.badgeBg} ${st.badgeText} ${st.badgeBorder}`}
                                >
                                  <span className="font-mono">{f.articleRef}</span>
                                  <span>·</span>
                                  <span className="truncate max-w-[200px]">{f.title}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* RIGHT PANEL (45%): Risk Gauge, Financial Headline & Structured Clause Cards */}
        <section
          aria-label={lang === 'fr' ? 'Rapport d’audit des clauses' : 'Clause audit report'}
          className={`${
            mobileTab === 'analysis' ? 'block' : 'hidden'
          } bg-[#FAFAF9] p-4 pb-24 sm:p-6 lg:block lg:h-[calc(100vh-105px)] lg:overflow-y-auto lg:pb-8`}
        >
          {/* Risk Score & Executive Summary Card */}
          <div className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              {/* Crisp Circular Risk Gauge (0-100) */}
              <div className="flex items-center gap-4">
                <div className="relative h-20 w-20 shrink-0">
                  <svg className="h-20 w-20 -rotate-90" viewBox="0 0 80 80">
                    <circle
                      cx="40"
                      cy="40"
                      r={radius}
                      fill="none"
                      stroke="#E7E5E4"
                      strokeWidth="6"
                    />
                    <circle
                      cx="40"
                      cy="40"
                      r={radius}
                      fill="none"
                      stroke={scoreMeta.stroke}
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={dashOffset}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-xl font-bold tracking-tight text-[#0F172A] tabular-nums">
                      {clampedScore}
                    </span>
                    <span className="text-[10px] font-medium text-[#78716C] tabular-nums">
                      / 100
                    </span>
                  </div>
                </div>

                <div>
                  <span
                    className="inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold"
                    style={{
                      backgroundColor: scoreMeta.bg,
                      color: scoreMeta.text,
                      borderColor: scoreMeta.border,
                    }}
                  >
                    {scoreMeta.label}
                  </span>
                  <h2 className="mt-1.5 text-sm font-semibold text-[#0F172A]">
                    {lang === 'fr' ? 'Indice de Risque Contractuel' : 'Contract Risk Index'}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#57534E] tabular-nums">
                    {counts.critical}{' '}
                    {lang === 'fr' ? 'critiques' : 'critical'} · {counts.medium}{' '}
                    {lang === 'fr' ? 'vigilance' : 'caution'} · {counts.info}{' '}
                    {lang === 'fr' ? 'conformes' : 'compliant'}
                  </p>
                </div>
              </div>
            </div>

            {/* Financial Exposure Headline */}
            <div className="mt-4 rounded-md border border-[#E7E5E4] bg-[#FAFAF9] px-3.5 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                {lang === 'fr' ? 'Exposition financière estimée' : 'Estimated Financial Exposure'}
              </div>
              <p className="mt-0.5 text-sm font-semibold text-[#0F172A] tabular-nums">
                {report.financialHeadline}
              </p>
            </div>

            {/* Executive Summary Points */}
            {report.summaryPoints.length > 0 && (
              <ul className="mt-3.5 space-y-1.5 border-t border-[#E7E5E4] pt-3.5">
                {report.summaryPoints.map((pt, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs leading-relaxed text-[#334155]">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0F172A]" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Filter Tabs */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              className="inline-flex rounded-md border border-[#E7E5E4] bg-[#F4F3EF] p-0.5"
            >
              {(
                [
                  { id: 'ALL', labelFr: 'Toutes', labelEn: 'All', count: counts.all },
                  { id: 'CRITICAL', labelFr: 'Critiques', labelEn: 'Critical', count: counts.critical },
                  { id: 'MEDIUM', labelFr: 'Vigilance', labelEn: 'Caution', count: counts.medium },
                  { id: 'INFO', labelFr: 'Conformes', labelEn: 'Compliant', count: counts.info },
                ] as const
              ).map((tab) => {
                const isActive = activeFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    aria-selected={isActive}
                    type="button"
                    onClick={() => setActiveFilter(tab.id)}
                    className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-[#FFFFFF] text-[#0F172A] shadow-sm'
                        : 'text-[#57534E] hover:text-[#0F172A]'
                    }`}
                  >
                    <span>{lang === 'fr' ? tab.labelFr : tab.labelEn}</span>
                    <span className="font-mono text-[11px] text-[#78716C] tabular-nums">
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Structured Clause Cards */}
          <div className="mt-4 space-y-3">
            {filteredFindings.length === 0 ? (
              <div className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-6 text-center text-xs text-[#57534E]">
                {lang === 'fr'
                  ? 'Aucune clause dans cette catégorie.'
                  : 'No clauses in this category.'}
              </div>
            ) : (
              filteredFindings.map((finding) => {
                const style = getSeverityStyle(finding.severity);
                const SeverityIcon = style.icon;
                const isSelected = selectedIds.includes(finding.id);
                const isActive = activeFindingId === finding.id;

                return (
                  <article
                    key={finding.id}
                    ref={(el) => {
                      cardRefs.current[finding.id] = el as HTMLDivElement | null;
                    }}
                    className={`overflow-hidden rounded-lg border bg-[#FFFFFF] transition-all ${
                      isActive
                        ? 'border-[#0F172A] ring-1 ring-[#0F172A]'
                        : 'border-[#E7E5E4] hover:border-[#D6D3D1]'
                    }`}
                  >
                    {/* Card Top Metadata Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F4F3EF] px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold ${style.badgeBg} ${style.badgeText} ${style.badgeBorder}`}
                        >
                          <SeverityIcon className="h-3 w-3" />
                          {severityLabel(finding.severity)}
                        </span>

                        <span className="rounded border border-[#E7E5E4] bg-[#FAFAF9] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#0F172A]">
                          {finding.articleRef}
                        </span>

                        <span className="font-mono text-[11px] text-[#78716C] tabular-nums">
                          P.{finding.page} · §{finding.paragraph}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {finding.verifiedQuote && (
                          <span className="inline-flex items-center gap-1 rounded border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-0.5 text-[10px] font-medium text-[#15803D]">
                            <ShieldCheck className="h-3 w-3" />
                            {lang === 'fr' ? 'Citation vérifiée' : 'Verified Quote'}
                          </span>
                        )}
                        {finding.isMissingClause && (
                          <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[10px] font-medium text-[#D97706]">
                            {lang === 'fr' ? 'Clause absente' : 'Missing Clause'}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Card Main Content */}
                    <div className="p-4">
                      <h3 className="text-sm font-semibold text-[#0F172A]">{finding.title}</h3>

                      {/* Exact Quote Callout */}
                      {finding.exactQuote && (
                        <blockquote className="mt-2.5 rounded border-l-2 border-[#CBD5E1] bg-[#FAFAF9] px-3 py-2 font-mono text-[11.5px] leading-relaxed text-[#475569]">
                          “{finding.exactQuote}”
                        </blockquote>
                      )}

                      {/* Plain Impact */}
                      <p className="mt-2.5 text-xs leading-relaxed text-[#334155]">
                        {finding.plainImpact}
                      </p>

                      {/* Financial Exposure Badge */}
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-md border border-[#E7E5E4] bg-[#F4F3EF] px-2.5 py-1 text-[11px] font-medium text-[#0F172A] tabular-nums">
                          <span className="text-[#57534E]">
                            {lang === 'fr' ? 'Enjeu :' : 'Exposure:'}
                          </span>
                          <span className="font-semibold">{finding.financialExposure}</span>
                        </span>
                      </div>
                    </div>

                    {/* Card Action Footer */}
                    <div className="print:hidden flex flex-wrap items-center justify-between gap-2 border-t border-[#E7E5E4] bg-[#FAFAF9] px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => handleLocateInDocument(finding)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#E7E5E4] bg-[#FFFFFF] px-2.5 py-1 text-xs font-medium text-[#0F172A] transition-colors hover:bg-[#F4F3EF]"
                      >
                        <Crosshair className="h-3.5 w-3.5 text-[#57534E]" />
                        {lang === 'fr' ? 'Localiser' : 'Locate'}
                      </button>

                      <label className="inline-flex cursor-pointer select-none items-center gap-2 text-xs font-medium text-[#0F172A]">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelect(finding.id)}
                          className="h-4 w-4 rounded border-[#CBD5E1] accent-[#0F172A]"
                        />
                        <span>
                          {lang === 'fr'
                            ? 'Inclure dans la négociation'
                            : 'Include in negotiation'}
                        </span>
                      </label>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>
      </main>

      {/* Mobile Sticky Bottom Negotiate CTA */}
      <div className="print:hidden fixed inset-x-0 bottom-0 z-30 border-t border-[#E7E5E4] bg-[#FFFFFF]/95 px-4 py-3 backdrop-blur-sm lg:hidden">
        <button
          type="button"
          onClick={onOpenNegotiate}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-[#0F172A] px-4 py-2.5 text-sm font-medium text-[#FFFFFF] transition-colors hover:bg-[#1E293B]"
        >
          <Scale className="h-4 w-4" />
          <span className="tabular-nums">
            {lang === 'fr'
              ? `Négocier (${selectedIds.length} ${selectedIds.length > 1 ? 'clauses' : 'clause'})`
              : `Negotiate (${selectedIds.length} ${selectedIds.length === 1 ? 'clause' : 'clauses'})`}
          </span>
        </button>
      </div>

      {/* Permanent Subtle Anti-UPL Legal Disclaimer Footer */}
      <footer className="border-t border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2.5 text-center text-[11px] leading-relaxed text-[#78716C]">
        {lang === 'fr'
          ? 'Avertissement : ClauseGuard IA fournit une analyse informative et une aide à la rédaction contractuelle. Cet outil ne constitue pas un conseil juridique au sens de la loi du 31 décembre 1971 et ne remplace pas un avocat inscrit au barreau.'
          : 'Disclaimer: ClauseGuard IA provides informational contract analysis and drafting assistance. This tool does not constitute legal advice or legal representation and does not replace a licensed attorney.'}
      </footer>
    </div>
  );
}
