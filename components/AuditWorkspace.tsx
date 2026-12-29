'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  Copy,
  Crosshair,
  Download,
  EyeOff,
  FileCode2,
  FileDiff,
  FileText,
  FilterX,
  Keyboard,
  Lock,
  Printer,
  Scale,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { ContractDiffView } from '@/components/ContractDiffView';
import { EmptyState } from '@/components/EmptyState';
import {
  RiskTelemetryPanel,
  ScoreMethodologyDrawer,
} from '@/components/RiskTelemetryPanel';
import { ShortcutsModal } from '@/components/ShortcutsModal';
import { useToast } from '@/components/ToastProvider';
import { useAuditShortcuts } from '@/hooks/useAuditShortcuts';
import {
  getNextSteppedFindingIndex,
  resolveActiveFinding,
} from '@/lib/domain/audit-shortcuts';
import { computeContractRedlineComparison } from '@/lib/domain/diff-engine';
import {
  countCustomizedPolicyRules,
  summarizePlaybookPolicy,
} from '@/lib/domain/playbook-policy';
import {
  buildRenewalIcsContent,
  buildRenewalIcsFilename,
  extractRenewalSchedule,
} from '@/lib/domain/renewal-extractor';
import {
  CATEGORY_METADATA,
  filterFindings,
  resolveFindingCategory,
  resolveReportRiskBreakdown,
} from '@/lib/domain/risk-scorer';
import {
  buildExportFilename,
  downloadExportedFile,
  formatAuditJson,
  formatAuditMarkdown,
} from '@/lib/services/export-service';
import type {
  AuditReport,
  ContractRole,
  ContractType,
  Lang,
  RiskCategory,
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
  focusedFindingRequest?: { id: string; nonce: number } | null;
}

type FilterTab = 'ALL' | RiskSeverity;
type MobileTab = 'analysis' | 'document';
type WorkspaceView = 'audit' | 'diff';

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
      stroke: 'var(--color-critical)',
      bg: 'var(--color-critical-surface)',
      text: 'var(--color-critical)',
      border: 'var(--color-critical-border)',
      badgeClass: 'bg-critical-surface text-critical border-critical-border',
      label: lang === 'fr' ? 'Risque élevé' : 'High Risk',
    };
  }
  if (score >= 40) {
    return {
      stroke: 'var(--color-caution)',
      bg: 'var(--color-caution-surface)',
      text: 'var(--color-caution)',
      border: 'var(--color-caution-border)',
      badgeClass: 'bg-caution-surface text-caution border-caution-border',
      label: lang === 'fr' ? 'Risque modéré' : 'Moderate Risk',
    };
  }
  return {
    stroke: 'var(--color-safe)',
    bg: 'var(--color-safe-surface)',
    text: 'var(--color-safe)',
    border: 'var(--color-safe-border)',
    badgeClass: 'bg-safe-surface text-safe border-safe-border',
    label: lang === 'fr' ? 'Risque maîtrisé' : 'Low Risk',
  };
}

function getSeverityStyle(severity: RiskSeverity) {
  switch (severity) {
    case 'CRITICAL':
      return {
        badgeBg: 'bg-critical-surface',
        badgeText: 'text-critical',
        badgeBorder: 'border-critical-border',
        highlightBg: 'bg-critical-surface',
        highlightBorder: 'border-critical',
        barColor: 'bg-critical',
        icon: AlertOctagon,
      };
    case 'MEDIUM':
      return {
        badgeBg: 'bg-caution-surface',
        badgeText: 'text-caution',
        badgeBorder: 'border-caution-border',
        highlightBg: 'bg-caution-surface',
        highlightBorder: 'border-caution',
        barColor: 'bg-caution',
        icon: AlertTriangle,
      };
    case 'INFO':
      return {
        badgeBg: 'bg-safe-surface',
        badgeText: 'text-safe',
        badgeBorder: 'border-safe-border',
        highlightBg: 'bg-safe-surface',
        highlightBorder: 'border-safe',
        barColor: 'bg-safe',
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
            className={`cursor-pointer rounded-sm border-b-2 px-1 py-0.5 text-obsidian transition-colors duration-150 ${style.highlightBg} ${style.highlightBorder} ${
              isActive ? 'ring-2 ring-obsidian ring-offset-1' : 'hover:brightness-95'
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
      className={`cursor-pointer rounded-sm border-b-2 px-1 py-0.5 text-obsidian transition-colors duration-150 ${style.highlightBg} ${style.highlightBorder} ${
        isActive ? 'ring-2 ring-obsidian ring-offset-1' : 'hover:brightness-95'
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
  focusedFindingRequest,
}: AuditWorkspaceProps) {
  const [activeFilter, setActiveFilter] = useState<FilterTab>('ALL');
  const [activeCategory, setActiveCategory] = useState<RiskCategory | 'ALL'>('ALL');
  const [isMethodologyOpen, setIsMethodologyOpen] = useState<boolean>(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState<boolean>(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState<boolean>(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>('');
  const [mobileTab, setMobileTab] = useState<MobileTab>('analysis');
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>('audit');
  const [activeFindingId, setActiveFindingId] = useState<string | null>(
    report.findings[0]?.id ?? null
  );

  const paragraphRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const toast = useToast();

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

  const riskBreakdown = useMemo(() => resolveReportRiskBreakdown(report), [report]);

  const renewalSchedule = useMemo(() => {
    const combinedText = report.paragraphs.map((p) => p.text).join('\n\n');
    return extractRenewalSchedule(combinedText, {
      referenceDate: report.analyzedAt,
      fileName: report.fileName,
    });
  }, [report.paragraphs, report.analyzedAt, report.fileName]);

  const filteredFindings = useMemo(
    () => filterFindings(report.findings, activeFilter, activeCategory),
    [report.findings, activeFilter, activeCategory]
  );

  useEffect(() => {
    setActiveCategory('ALL');
    setActiveFilter('ALL');
    setActiveFindingId(report.findings[0]?.id ?? null);
  }, [report.id, report.findings]);

  useEffect(() => {
    if (!isExportMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(event.target as Node)
      ) {
        setIsExportMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isExportMenuOpen]);

  const projectedDelta = useMemo(
    () => computeContractRedlineComparison(report, selectedIds).scoreDelta,
    [report, selectedIds]
  );

  const scoreMeta = getScoreMeta(report.riskScore, lang);
  const clampedScore = Math.max(0, Math.min(100, Math.round(report.riskScore)));
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clampedScore / 100) * circumference;

  const activeFinding = useMemo(
    () => resolveActiveFinding(filteredFindings, report.findings, activeFindingId),
    [filteredFindings, report.findings, activeFindingId]
  );

  const getScrollBehavior = (): ScrollBehavior => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return 'auto';
    }
    return 'smooth';
  };

  const handleLocateInDocument = (finding: RiskFinding) => {
    setWorkspaceView('audit');
    setActiveFindingId(finding.id);
    setMobileTab('document');
    const key = `${finding.page}-${finding.paragraph}`;
    const behavior = getScrollBehavior();
    requestAnimationFrame(() => {
      const el = paragraphRefs.current[key];
      if (el) {
        el.scrollIntoView({ behavior, block: 'center' });
      }
    });
  };

  const handleJumpToCard = (finding: RiskFinding) => {
    setWorkspaceView('audit');
    setActiveFindingId(finding.id);
    if (activeFilter !== 'ALL' && activeFilter !== finding.severity) {
      setActiveFilter('ALL');
    }
    if (activeCategory !== 'ALL' && resolveFindingCategory(finding) !== activeCategory) {
      setActiveCategory('ALL');
    }
    setMobileTab('analysis');
    const behavior = getScrollBehavior();
    requestAnimationFrame(() => {
      const el = cardRefs.current[finding.id];
      if (el) {
        el.scrollIntoView({ behavior, block: 'center' });
      }
    });
  };

  const handleStepFinding = (direction: 1 | -1) => {
    const list = filteredFindings.length > 0 ? filteredFindings : report.findings;
    if (list.length === 0) return;

    const nextIndex = getNextSteppedFindingIndex(list, activeFindingId, direction);
    if (nextIndex < 0 || nextIndex >= list.length) return;

    const nextFinding = list[nextIndex];
    setWorkspaceView('audit');
    setMobileTab('analysis');
    setActiveFindingId(nextFinding.id);
    setLiveAnnouncement(
      lang === 'fr'
        ? `Clause ${nextIndex + 1} sur ${list.length} : ${nextFinding.title} (${nextFinding.articleRef})`
        : `Finding ${nextIndex + 1} of ${list.length}: ${nextFinding.title} (${nextFinding.articleRef})`
    );

    const behavior = getScrollBehavior();
    requestAnimationFrame(() => {
      const el = cardRefs.current[nextFinding.id];
      if (el) {
        el.scrollIntoView({ behavior, block: 'center' });
      }
    });
  };

  const handleToggleActiveFindingSelection = () => {
    if (!activeFinding) return;
    const willSelect = !selectedIds.includes(activeFinding.id);
    setActiveFindingId(activeFinding.id);
    onToggleSelect(activeFinding.id);
    setLiveAnnouncement(
      lang === 'fr'
        ? willSelect
          ? `Clause incluse dans la négociation : ${activeFinding.title}`
          : `Clause retirée de la négociation : ${activeFinding.title}`
        : willSelect
          ? `Included in negotiation: ${activeFinding.title}`
          : `Removed from negotiation: ${activeFinding.title}`
    );
  };

  useAuditShortcuts({
    enabled: !isMethodologyOpen && !isExportMenuOpen,
    isShortcutsModalOpen: isShortcutsOpen,
    onNextFinding: () => handleStepFinding(1),
    onPrevFinding: () => handleStepFinding(-1),
    onToggleSelectActive: handleToggleActiveFindingSelection,
    onLocateActive: () => {
      if (!activeFinding) return;
      handleLocateInDocument(activeFinding);
      setLiveAnnouncement(
        lang === 'fr'
          ? `Localisation dans le contrat : ${activeFinding.articleRef}`
          : `Located in contract: ${activeFinding.articleRef}`
      );
    },
    onOpenNegotiate,
    onToggleDiffView: () =>
      setWorkspaceView((prev) => {
        const next = prev === 'audit' ? 'diff' : 'audit';
        setLiveAnnouncement(
          lang === 'fr'
            ? next === 'diff'
              ? 'Vue Redline V1/V2 activée.'
              : 'Vue Audit activée.'
            : next === 'diff'
              ? 'Switched to V1/V2 Redline Diff view.'
              : 'Switched to Audit view.'
        );
        return next;
      }),
    onToggleHelp: () => setIsShortcutsOpen((prev) => !prev),
    onCloseHelp: () => setIsShortcutsOpen(false),
  });

  // Focus and scroll to a clause requested externally (e.g., via Cmd+K Command Palette)
  useEffect(() => {
    if (!focusedFindingRequest) return;
    const target = report.findings.find((f) => f.id === focusedFindingRequest.id);
    if (!target) return;

    setWorkspaceView('audit');
    setActiveFindingId(target.id);
    setActiveFilter('ALL');
    setActiveCategory('ALL');
    setMobileTab('analysis');

    const key = `${target.page}-${target.paragraph}`;
    requestAnimationFrame(() => {
      const cardEl = cardRefs.current[target.id];
      if (cardEl) {
        cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      const paraEl = paragraphRefs.current[key];
      if (paraEl) {
        paraEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  }, [focusedFindingRequest, report.findings]);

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

  const handlePrintPdf = () => {
    setIsExportMenuOpen(false);
    window.requestAnimationFrame(() => {
      window.print();
    });
  };

  const handleExportMarkdown = () => {
    const markdown = formatAuditMarkdown(report, {
      lang,
      selectedIds,
      includeSourceText: true,
    });
    const filename = buildExportFilename(report.fileName, 'md', report.analyzedAt);
    const ok = downloadExportedFile(markdown, filename, 'text/markdown;charset=utf-8');
    setIsExportMenuOpen(false);
    if (ok) {
      toast.success(
        lang === 'fr'
          ? `Rapport Markdown téléchargé (${filename}).`
          : `Markdown report downloaded (${filename}).`
      );
    } else {
      toast.error(
        lang === 'fr'
          ? 'Impossible de générer le téléchargement Markdown.'
          : 'Unable to download Markdown report.'
      );
    }
  };

  const handleExportJson = () => {
    const json = formatAuditJson(report, { lang, selectedIds });
    const filename = buildExportFilename(report.fileName, 'json', report.analyzedAt);
    const ok = downloadExportedFile(json, filename, 'application/json;charset=utf-8');
    setIsExportMenuOpen(false);
    if (ok) {
      toast.success(
        lang === 'fr'
          ? `Export JSON structuré téléchargé (${filename}).`
          : `Structured JSON exported (${filename}).`
      );
    } else {
      toast.error(
        lang === 'fr'
          ? 'Impossible de générer le téléchargement JSON.'
          : 'Unable to download JSON export.'
      );
    }
  };

  const handleCopyMarkdown = async () => {
    const markdown = formatAuditMarkdown(report, {
      lang,
      selectedIds,
      includeSourceText: false,
    });
    try {
      await navigator.clipboard.writeText(markdown);
    } catch {
      const area = document.createElement('textarea');
      area.value = markdown;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
    }
    setIsExportMenuOpen(false);
    toast.success(
      lang === 'fr'
        ? 'Synthèse Markdown copiée dans le presse-papiers.'
        : 'Markdown summary copied to clipboard.'
    );
  };

  const handleExportRenewalIcs = () => {
    const icsContent = buildRenewalIcsContent(renewalSchedule, {
      fileName: report.fileName,
      lang,
      dtStampIso: report.analyzedAt,
    });
    const filename = buildRenewalIcsFilename(report.fileName);
    const ok = downloadExportedFile(icsContent, filename, 'text/calendar;charset=utf-8');
    setIsExportMenuOpen(false);
    if (ok) {
      toast.success(
        lang === 'fr'
          ? `Rappel calendrier (.ics) téléchargé — préavis avant le ${renewalSchedule.noticeDeadlineIso}.`
          : `Calendar reminder (.ics) downloaded — notice due by ${renewalSchedule.noticeDeadlineIso}.`
      );
    } else {
      toast.error(
        lang === 'fr'
          ? 'Impossible de générer le fichier calendrier .ics.'
          : 'Unable to download .ics calendar reminder.'
      );
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-alabaster text-obsidian print:bg-surface">
      {/* Cabinet-Grade A4 Print Dossier Header (visible only when printing) */}
      <div className="print-only border-b-2 border-obsidian pb-3 mb-4">
        <div className="flex items-baseline justify-between gap-4">
          <div className="flex items-baseline gap-2">
            <span className="font-serif text-lg font-semibold tracking-tight text-obsidian">
              ClauseGuard
            </span>
            <span className="font-mono text-xs font-medium uppercase tracking-widest text-ink-muted">
              IA · {lang === 'fr' ? 'Dossier d’Audit Contractuel' : 'Contract Audit Dossier'}
            </span>
          </div>
          <span className="font-mono text-xs text-ink-muted tabular-nums">
            {formattedDate}
          </span>
        </div>
      </div>

      {/* Fixed Editorial Header */}
      <header className="print-static-header sticky top-0 z-30 border-b border-hairline bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Left: Back + Document Title + Role */}
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="print:hidden inline-flex h-8 items-center gap-1.5 rounded-md border border-hairline bg-surface px-2.5 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{lang === 'fr' ? 'Retour' : 'Back'}</span>
            </button>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-sm font-semibold tracking-tight text-obsidian sm:text-base">
                  {report.fileName}
                </h1>
                <span className="inline-flex items-center rounded-md border border-hairline bg-stonebg px-2 py-0.5 text-xs font-medium text-obsidian">
                  {ROLE_LABELS[lang][report.userRole]}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-subtle">
                <span>{CONTRACT_TYPE_LABELS[lang][report.contractType]}</span>
                <span>·</span>
                <span className="tabular-nums">{formattedDate}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 font-mono text-xs uppercase tracking-wider text-obsidian">
                  <Sparkles className="h-3 w-3 text-ink-subtle" />
                  {report.mode === 'ai'
                    ? lang === 'fr'
                      ? 'Audit IA'
                      : 'AI Audit'
                    : lang === 'fr'
                      ? 'Moteur Déterministe'
                      : 'Deterministic Engine'}
                </span>
                {report.appliedPolicy &&
                  countCustomizedPolicyRules(report.appliedPolicy) > 0 && (
                    <>
                      <span>·</span>
                      <span
                        title={summarizePlaybookPolicy(report.appliedPolicy, lang).join(' · ')}
                        className="inline-flex items-center rounded border border-caution-border bg-caution-soft px-2 py-0.5 font-mono text-[11px] font-medium text-caution-ink tabular-nums"
                      >
                        {lang === 'fr'
                          ? `Playbook perso (${countCustomizedPolicyRules(report.appliedPolicy)})`
                          : `Custom Playbook (${countCustomizedPolicyRules(report.appliedPolicy)})`}
                      </span>
                    </>
                  )}
              </div>
            </div>
          </div>

          {/* Right: View Switcher + Security Badges + Print + Primary Negotiate CTA */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Audit vs Redline V1/V2 View Switcher */}
            <div
              role="tablist"
              aria-label={lang === 'fr' ? 'Mode de vue de l’audit' : 'Audit view mode'}
              className="print:hidden inline-flex rounded-md border border-hairline bg-stonebg p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={workspaceView === 'audit'}
                onClick={() => setWorkspaceView('audit')}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                  workspaceView === 'audit'
                    ? 'bg-surface text-obsidian shadow-sm'
                    : 'text-ink-subtle hover:text-obsidian'
                }`}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{lang === 'fr' ? 'Audit' : 'Audit'}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={workspaceView === 'diff'}
                onClick={() => setWorkspaceView('diff')}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                  workspaceView === 'diff'
                    ? 'bg-surface text-obsidian shadow-sm'
                    : 'text-ink-subtle hover:text-obsidian'
                }`}
              >
                <FileDiff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{lang === 'fr' ? 'Redline V1/V2' : 'V1/V2 Diff'}</span>
                {projectedDelta < 0 && (
                  <span className="rounded bg-safe-surface px-1.5 py-0.5 font-mono text-[11px] font-semibold text-safe tabular-nums">
                    {projectedDelta}
                  </span>
                )}
              </button>
            </div>

            {report.zeroRetention && (
              <span
                title={
                  lang === 'fr'
                    ? 'Aucune donnée conservée sur serveur'
                    : 'No document retained on server'
                }
                className="hidden items-center gap-1 rounded-md border border-safe-border bg-safe-surface px-2 py-1 text-xs font-medium text-safe xl:inline-flex"
              >
                <Lock className="h-3 w-3" />
                {lang === 'fr' ? 'Zéro Rétention' : 'Zero-Retention'}
              </span>
            )}

            <span className="hidden items-center gap-1 rounded-md border border-hairline bg-alabaster px-2 py-1 text-xs font-medium text-ink-subtle tabular-nums md:inline-flex">
              <EyeOff className="h-3 w-3 text-obsidian" />
              {report.piiRedactedCount}{' '}
              {lang === 'fr' ? 'PII masquées' : 'PII redacted'}
            </span>

            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={isShortcutsOpen}
              onClick={() => setIsShortcutsOpen(true)}
              title={
                lang === 'fr'
                  ? 'Raccourcis clavier (?)'
                  : 'Keyboard shortcuts (?)'
              }
              aria-label={
                lang === 'fr'
                  ? 'Ouvrir l’aide des raccourcis clavier'
                  : 'Open keyboard shortcuts help'
              }
              className="print:hidden hidden h-8 items-center gap-1.5 rounded-md border border-hairline bg-surface px-2.5 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg sm:inline-flex"
            >
              <Keyboard className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
              <kbd className="rounded border border-hairline bg-alabaster px-1.5 py-0.5 font-mono text-xs font-semibold text-obsidian">
                ?
              </kbd>
            </button>

            <div ref={exportMenuRef} className="no-print relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={isExportMenuOpen}
                onClick={() => setIsExportMenuOpen((prev) => !prev)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {lang === 'fr' ? 'Exporter' : 'Export'}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-ink-subtle transition-transform duration-150 ${
                    isExportMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {isExportMenuOpen && (
                <div
                  role="menu"
                  aria-label={lang === 'fr' ? 'Formats d’export' : 'Export formats'}
                  className="animate-palette-enter absolute right-0 z-40 mt-1.5 w-60 rounded-lg border border-hairline bg-surface p-1.5 shadow-lg"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handlePrintPdf}
                    className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
                  >
                    <Printer className="h-3.5 w-3.5 shrink-0 text-ink-subtle" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div>{lang === 'fr' ? 'Imprimer / PDF (A4)' : 'Print / PDF (A4)'}</div>
                      <div className="text-xs text-ink-muted">
                        {lang === 'fr' ? 'Mise en page cabinet complète' : 'Full A4 dossier layout'}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleExportMarkdown}
                    className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0 text-ink-subtle" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div>{lang === 'fr' ? 'Rapport Markdown (.md)' : 'Markdown Report (.md)'}</div>
                      <div className="text-xs text-ink-muted">
                        {lang === 'fr' ? 'Synthèse, télémétrie & texte' : 'Summary, telemetry & text'}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleExportJson}
                    className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
                  >
                    <FileCode2 className="h-3.5 w-3.5 shrink-0 text-ink-subtle" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div>{lang === 'fr' ? 'Données JSON (.json)' : 'Structured JSON (.json)'}</div>
                      <div className="text-xs text-ink-muted">
                        {lang === 'fr' ? 'Schéma complet & scores' : 'Full schema & telemetry'}
                      </div>
                    </div>
                  </button>

                  {renewalSchedule.detected && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleExportRenewalIcs}
                      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
                    >
                      <CalendarPlus className="h-3.5 w-3.5 shrink-0 text-caution" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <div>{lang === 'fr' ? 'Rappel préavis (.ics)' : 'Renewal deadline (.ics)'}</div>
                        <div className="text-xs text-ink-muted tabular-nums">
                          {lang === 'fr'
                            ? `Échéance ${renewalSchedule.noticeDeadlineIso}`
                            : `Due ${renewalSchedule.noticeDeadlineIso}`}
                        </div>
                      </div>
                    </button>
                  )}

                  <div className="my-1 border-t border-hairline" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleCopyMarkdown}
                    className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
                  >
                    <Copy className="h-3.5 w-3.5 shrink-0 text-ink-subtle" aria-hidden="true" />
                    <span>
                      {lang === 'fr' ? 'Copier en Markdown' : 'Copy as Markdown'}
                    </span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenNegotiate}
              className="print:hidden hidden h-8 items-center gap-2 rounded-md bg-obsidian px-3.5 text-xs font-medium text-surface transition-colors duration-150 hover:bg-obsidian-hover lg:inline-flex"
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
        {workspaceView === 'audit' && (
          <div className="print:hidden flex border-t border-hairline bg-alabaster lg:hidden">
            <button
              type="button"
              onClick={() => setMobileTab('analysis')}
              className={`flex-1 py-2.5 text-center text-xs font-semibold transition-colors duration-150 ${
                mobileTab === 'analysis'
                  ? 'border-b-2 border-obsidian bg-surface text-obsidian'
                  : 'text-ink-subtle'
              }`}
            >
              {lang === 'fr' ? `Analyse (${counts.all})` : `Analysis (${counts.all})`}
            </button>
            <button
              type="button"
              onClick={() => setMobileTab('document')}
              className={`flex-1 py-2.5 text-center text-xs font-semibold transition-colors duration-150 ${
                mobileTab === 'document'
                  ? 'border-b-2 border-obsidian bg-surface text-obsidian'
                  : 'text-ink-subtle'
              }`}
            >
              {lang === 'fr'
                ? `Document (${report.paragraphs.length} §)`
                : `Document (${report.paragraphs.length} §)`}
            </button>
          </div>
        )}
      </header>

      {/* Main Content: Redline V1 vs V2 Diff View OR Split-Screen Audit Workspace */}
      {workspaceView === 'diff' ? (
        <ContractDiffView
          lang={lang}
          report={report}
          selectedIds={selectedIds}
          onToggleSelect={onToggleSelect}
          onLocateFinding={handleLocateInDocument}
          onOpenNegotiate={onOpenNegotiate}
          onBackToAudit={() => setWorkspaceView('audit')}
        />
      ) : (
      <div className="print-split-stack mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 lg:grid-cols-[55%_45%]">
        {/* LEFT PANEL (55%): Indexed Document Viewer (placed after analysis in A4 print flow) */}
        <section
          aria-label={lang === 'fr' ? 'Document contractuel indexé' : 'Indexed contract document'}
          className={`${
            mobileTab === 'document' ? 'block' : 'hidden'
          } print-flow print-break-before border-r border-hairline bg-stonebg p-4 sm:p-6 lg:col-start-1 lg:row-start-1 lg:block lg:h-[calc(100vh-105px)] lg:overflow-y-auto`}
        >
          <div className="print-surface-clean mx-auto max-w-3xl rounded-lg border border-hairline bg-surface shadow-sm">
            {/* Paper Sheet Header */}
            <div className="flex items-center justify-between border-b border-hairline px-6 py-4">
              <div className="flex items-center gap-2.5">
                <FileText className="h-4 w-4 text-ink-subtle" />
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                  {lang === 'fr' ? 'Texte source indexé' : 'Indexed Source Document'}
                </span>
              </div>
              <span className="font-mono text-xs text-ink-subtle tabular-nums">
                {report.paragraphs.length}{' '}
                {lang === 'fr' ? 'paragraphes' : 'paragraphs'}
              </span>
            </div>

            {/* Paper Body */}
            <div className="divide-y divide-stonebg px-6 py-5 sm:px-8">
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
                    className={`py-3.5 transition-colors duration-150 first:pt-1 last:pb-1 ${
                      isTargeted ? 'rounded-md bg-alabaster px-2.5 -mx-2.5' : ''
                    }`}
                  >
                    {isNewPage && (
                      <div className="mb-3 flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold uppercase tracking-widest text-ink-muted">
                          {lang === 'fr' ? `Page ${p.page}` : `Page ${p.page}`}
                        </span>
                        <div className="h-px flex-1 bg-hairline" />
                      </div>
                    )}

                    <div className="flex items-start gap-3.5">
                      <span className="mt-1 w-9 shrink-0 select-none font-mono text-xs text-ink-muted tabular-nums">
                        §{p.paragraph}
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="text-[13.5px] leading-[1.7] text-obsidian-hover">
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
                                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium transition-opacity duration-150 hover:opacity-80 ${st.badgeBg} ${st.badgeText} ${st.badgeBorder}`}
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
          } print-flow bg-alabaster p-4 pb-24 sm:p-6 lg:col-start-2 lg:row-start-1 lg:block lg:h-[calc(100vh-105px)] lg:overflow-y-auto lg:pb-8`}
        >
          {/* Risk Score & Executive Summary Card */}
          <div className="print-surface-clean print-avoid-break rounded-lg border border-hairline bg-surface p-5">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              {/* Crisp Circular Risk Gauge (0-100) */}
              <div className="flex items-center gap-4">
                <div className="relative h-20 w-20 shrink-0">
                  <svg className="h-20 w-20 -rotate-90" viewBox="0 0 80 80" role="img" aria-label={`${lang === 'fr' ? 'Score de risque' : 'Risk score'} ${clampedScore} / 100`}>
                    <circle
                      cx="40"
                      cy="40"
                      r={radius}
                      fill="none"
                      stroke="var(--color-hairline)"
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
                    <span className="text-xl font-bold tracking-tight text-obsidian tabular-nums">
                      {clampedScore}
                    </span>
                    <span className="text-xs font-medium text-ink-muted tabular-nums">
                      / 100
                    </span>
                  </div>
                </div>

                <div>
                  <span
                    className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-semibold ${scoreMeta.badgeClass}`}
                  >
                    {scoreMeta.label}
                  </span>
                  <h2 className="mt-1.5 text-sm font-semibold text-obsidian">
                    {lang === 'fr' ? 'Indice de Risque Contractuel' : 'Contract Risk Index'}
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-subtle tabular-nums">
                    {counts.critical}{' '}
                    {lang === 'fr' ? 'critiques' : 'critical'} · {counts.medium}{' '}
                    {lang === 'fr' ? 'vigilance' : 'caution'} · {counts.info}{' '}
                    {lang === 'fr' ? 'conformes' : 'compliant'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={isMethodologyOpen}
                onClick={() => setIsMethodologyOpen(true)}
                className="print:hidden inline-flex items-center gap-1.5 self-start rounded-md border border-hairline bg-alabaster px-2.5 py-1.5 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg sm:ml-auto"
              >
                <BookOpen className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
                <span>{lang === 'fr' ? 'Comment est calculé ce score ?' : 'How is this scored?'}</span>
              </button>
            </div>

            {/* Financial Exposure Headline */}
            <div className="mt-4 rounded-md border border-hairline bg-alabaster px-3.5 py-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                {lang === 'fr' ? 'Exposition financière estimée' : 'Estimated Financial Exposure'}
              </div>
              <p className="mt-0.5 text-sm font-semibold text-obsidian tabular-nums">
                {report.financialHeadline}
              </p>
            </div>

            {/* Executive Summary Points */}
            {report.summaryPoints.length > 0 && (
              <ul className="mt-3.5 space-y-1.5 border-t border-hairline pt-3.5">
                {report.summaryPoints.map((pt, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs leading-relaxed text-ink-secondary">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-obsidian" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Tacit Renewal & Notice Deadline Guard */}
          {renewalSchedule.detected && (
            <div
              className={`print-surface-clean print-avoid-break mt-4 rounded-lg border p-4 ${
                renewalSchedule.isTacitRenewal
                  ? 'border-caution-border bg-caution-surface'
                  : 'border-hairline bg-surface'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <CalendarClock
                      className={`h-4 w-4 shrink-0 ${
                        renewalSchedule.isTacitRenewal ? 'text-caution' : 'text-obsidian'
                      }`}
                      aria-hidden="true"
                    />
                    <span
                      className={`text-xs font-semibold uppercase tracking-wider ${
                        renewalSchedule.isTacitRenewal ? 'text-caution-ink' : 'text-obsidian'
                      }`}
                    >
                      {renewalSchedule.isTacitRenewal
                        ? lang === 'fr'
                          ? 'Reconduction tacite détectée'
                          : 'Tacit / Auto-Renewal Detected'
                        : lang === 'fr'
                          ? 'Échéance & Préavis détectés'
                          : 'Term & Notice Deadline'}
                    </span>
                    <span className="rounded border border-caution-border bg-surface px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-caution-ink">
                      {lang === 'fr'
                        ? `Préavis ${renewalSchedule.noticeLabel.fr}`
                        : `${renewalSchedule.noticeLabel.en} notice`}
                    </span>
                  </div>

                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                    <div className="rounded border border-hairline bg-surface px-2.5 py-1.5">
                      <div className="text-xs text-ink-muted">
                        {lang === 'fr' ? 'Date limite préavis' : 'Notice deadline'}
                      </div>
                      <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-obsidian">
                        {renewalSchedule.noticeDeadlineIso}
                      </div>
                    </div>
                    <div className="rounded border border-hairline bg-surface px-2.5 py-1.5">
                      <div className="text-xs text-ink-muted">
                        {lang === 'fr' ? 'Renouvellement' : 'Renewal date'}
                      </div>
                      <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-obsidian">
                        {renewalSchedule.renewalDateIso}
                      </div>
                    </div>
                    <div className="col-span-2 rounded border border-hairline bg-surface px-2.5 py-1.5 sm:col-span-1">
                      <div className="text-xs text-ink-muted">
                        {lang === 'fr' ? 'Cycle' : 'Cycle'}
                      </div>
                      <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-obsidian">
                        {renewalSchedule.termLabel[lang]}
                      </div>
                    </div>
                  </div>

                  {renewalSchedule.matchedClause && (
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-ink-secondary">
                      « {renewalSchedule.matchedClause} »
                    </p>
                  )}

                  <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
                    {renewalSchedule.dateConfidence === 'explicit_in_contract'
                      ? lang === 'fr'
                        ? `Calculé depuis la date contractuelle (${renewalSchedule.effectiveDateIso ?? renewalSchedule.renewalDateIso}) • alerte J-14 (${renewalSchedule.earlyAlertDateIso}) incluse.`
                        : `Anchored on contract date (${renewalSchedule.effectiveDateIso ?? renewalSchedule.renewalDateIso}) • includes 14d alert (${renewalSchedule.earlyAlertDateIso}).`
                      : lang === 'fr'
                        ? `Estimation depuis la date d’audit • alerte J-14 (${renewalSchedule.earlyAlertDateIso}) incluse, ajustez si besoin après import.`
                        : `Estimated from audit date • includes 14d alert (${renewalSchedule.earlyAlertDateIso}), adjust after calendar import if needed.`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleExportRenewalIcs}
                  className="no-print inline-flex shrink-0 items-center gap-1.5 rounded-md border border-obsidian bg-obsidian px-3 py-1.5 text-xs font-medium text-surface transition-colors duration-150 hover:bg-obsidian-hover"
                >
                  <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{lang === 'fr' ? 'Exporter (.ics)' : 'Add to Calendar (.ics)'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Category Risk Telemetry Panel */}
          <RiskTelemetryPanel
            lang={lang}
            breakdown={riskBreakdown}
            findings={report.findings}
            activeCategory={activeCategory}
            isMethodologyOpen={isMethodologyOpen}
            onSelectCategory={setActiveCategory}
            onOpenMethodology={() => setIsMethodologyOpen(true)}
            onSelectFinding={handleJumpToCard}
          />

          {/* Filter Tabs */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              className="inline-flex rounded-md border border-hairline bg-stonebg p-0.5"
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
                    className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
                      isActive
                        ? 'bg-surface text-obsidian shadow-sm'
                        : 'text-ink-subtle hover:text-obsidian'
                    }`}
                  >
                    <span>{lang === 'fr' ? tab.labelFr : tab.labelEn}</span>
                    <span className="font-mono text-xs text-ink-muted tabular-nums">
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {activeCategory !== 'ALL' && (
              <button
                type="button"
                onClick={() => setActiveCategory('ALL')}
                className="print:hidden inline-flex items-center gap-1.5 rounded-md border border-obsidian bg-surface px-2.5 py-1.5 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
              >
                <span>{CATEGORY_METADATA[activeCategory].shortLabel[lang]}</span>
                <FilterX className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Power-User Keyboard Shortcuts Hint Bar */}
          <div className="print:hidden mt-3 hidden items-center justify-between rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs text-ink-subtle lg:flex">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-hairline bg-alabaster px-1.5 py-0.5 font-mono text-xs font-semibold text-obsidian">
                  J
                </kbd>
                <span>/</span>
                <kbd className="rounded border border-hairline bg-alabaster px-1.5 py-0.5 font-mono text-xs font-semibold text-obsidian">
                  K
                </kbd>
                <span>{lang === 'fr' ? 'naviguer' : 'navigate'}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-hairline bg-alabaster px-1.5 py-0.5 font-mono text-xs font-semibold text-obsidian">
                  X
                </kbd>
                <span>{lang === 'fr' ? 'sélectionner' : 'select'}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-hairline bg-alabaster px-1.5 py-0.5 font-mono text-xs font-semibold text-obsidian">
                  L
                </kbd>
                <span>{lang === 'fr' ? 'localiser' : 'locate'}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-hairline bg-alabaster px-1.5 py-0.5 font-mono text-xs font-semibold text-obsidian">
                  D
                </kbd>
                <span>Redline</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsShortcutsOpen(true)}
              className="inline-flex items-center gap-1 font-medium text-obsidian underline-offset-2 hover:underline"
            >
              <kbd className="rounded border border-hairline bg-alabaster px-1.5 py-0.5 font-mono text-xs font-semibold text-obsidian">
                ?
              </kbd>
              <span>{lang === 'fr' ? 'Tous les raccourcis' : 'All shortcuts'}</span>
            </button>
          </div>

          {/* Structured Clause Cards */}
          <div className="mt-3 space-y-3">
            {filteredFindings.length === 0 ? (
              report.findings.length === 0 ? (
                <EmptyState
                  variant="clean-audit"
                  title={
                    lang === 'fr'
                      ? 'Aucune clause à risque détectée'
                      : 'No risky clauses detected'
                  }
                  description={
                    lang === 'fr'
                      ? 'Le moteur d’audit n’a relevé aucune clause critique ou de vigilance dans ce contrat. Exportez un certificat Markdown ou auditez un autre document.'
                      : 'The audit engine found no critical or caution clauses in this contract. Export a Markdown audit summary or analyze another document.'
                  }
                  action={{
                    label:
                      lang === 'fr'
                        ? 'Exporter le rapport (.md)'
                        : 'Export report (.md)',
                    onClick: handleExportMarkdown,
                    icon: <Download className="h-3.5 w-3.5" aria-hidden="true" />,
                  }}
                  secondaryAction={{
                    label:
                      lang === 'fr'
                        ? 'Auditer un autre contrat'
                        : 'Audit another contract',
                    onClick: onBack,
                  }}
                />
              ) : (
                <EmptyState
                  variant="filtered-findings"
                  title={
                    lang === 'fr'
                      ? 'Aucune clause pour ces filtres'
                      : 'No clauses match active filters'
                  }
                  description={
                    lang === 'fr'
                      ? 'La combinaison actuelle de sévérité et de domaine juridique ne contient aucune clause. Réinitialisez les filtres pour afficher tout le rapport.'
                      : 'The current severity and legal-domain filter combination returned zero clauses. Reset filters to inspect the full audit report.'
                  }
                  action={{
                    label:
                      lang === 'fr'
                        ? 'Réinitialiser les filtres'
                        : 'Reset filters',
                    onClick: () => {
                      setActiveFilter('ALL');
                      setActiveCategory('ALL');
                    },
                    icon: <FilterX className="h-3.5 w-3.5" aria-hidden="true" />,
                  }}
                />
              )
            ) : (
              filteredFindings.map((finding) => {
                const style = getSeverityStyle(finding.severity);
                const SeverityIcon = style.icon;
                const isSelected = selectedIds.includes(finding.id);
                const isActive = activeFindingId === finding.id;
                const findingCategory = resolveFindingCategory(finding);

                return (
                  <article
                    key={finding.id}
                    data-finding-id={finding.id}
                    aria-current={isActive ? 'true' : undefined}
                    onClick={() => setActiveFindingId(finding.id)}
                    ref={(el) => {
                      cardRefs.current[finding.id] = el as HTMLDivElement | null;
                    }}
                    className={`overflow-hidden rounded-lg border bg-surface transition-colors duration-150 ${
                      isActive
                        ? 'border-obsidian ring-1 ring-obsidian'
                        : 'border-hairline hover:border-hairline-strong'
                    }`}
                  >
                    {/* Card Top Metadata Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stonebg px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-semibold ${style.badgeBg} ${style.badgeText} ${style.badgeBorder}`}
                        >
                          <SeverityIcon className="h-3 w-3" />
                          {severityLabel(finding.severity)}
                        </span>

                        <span className="rounded border border-hairline bg-alabaster px-1.5 py-0.5 font-mono text-xs font-medium text-obsidian">
                          {finding.articleRef}
                        </span>

                        <span className="rounded border border-hairline bg-stonebg px-1.5 py-0.5 text-xs font-medium text-ink-secondary">
                          {CATEGORY_METADATA[findingCategory].shortLabel[lang]}
                        </span>

                        <span className="font-mono text-xs text-ink-muted tabular-nums">
                          P.{finding.page} · §{finding.paragraph}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {finding.verifiedQuote && (
                          <span className="inline-flex items-center gap-1 rounded border border-safe-border bg-safe-surface px-2 py-0.5 text-xs font-medium text-safe">
                            <ShieldCheck className="h-3 w-3" />
                            {lang === 'fr' ? 'Citation vérifiée' : 'Verified Quote'}
                          </span>
                        )}
                        {finding.isMissingClause && (
                          <span className="inline-flex items-center rounded border border-caution-border bg-caution-surface px-2 py-0.5 text-xs font-medium text-caution">
                            {lang === 'fr' ? 'Clause absente' : 'Missing Clause'}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Card Main Content */}
                    <div className="p-4">
                      <h3 className="text-sm font-semibold text-obsidian">{finding.title}</h3>

                      {/* Exact Quote Callout */}
                      {finding.exactQuote && (
                        <blockquote className="mt-2.5 rounded border-l-2 border-border-muted bg-alabaster px-3 py-2 font-mono text-xs leading-relaxed text-ink-muted">
                          “{finding.exactQuote}”
                        </blockquote>
                      )}

                      {/* Plain Impact */}
                      <p className="mt-2.5 text-xs leading-relaxed text-ink-secondary">
                        {finding.plainImpact}
                      </p>

                      {/* Financial Exposure Badge */}
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-stonebg px-2.5 py-1 text-xs font-medium text-obsidian tabular-nums">
                          <span className="text-ink-subtle">
                            {lang === 'fr' ? 'Enjeu :' : 'Exposure:'}
                          </span>
                          <span className="font-semibold">{finding.financialExposure}</span>
                        </span>
                      </div>
                    </div>

                    {/* Card Action Footer */}
                    <div className="print:hidden flex flex-wrap items-center justify-between gap-2 border-t border-hairline bg-alabaster px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => handleLocateInDocument(finding)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
                      >
                        <Crosshair className="h-3.5 w-3.5 text-ink-subtle" />
                        {lang === 'fr' ? 'Localiser' : 'Locate'}
                      </button>

                      <label className="inline-flex cursor-pointer select-none items-center gap-2 text-xs font-medium text-obsidian">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelect(finding.id)}
                          className="h-4 w-4 rounded border-border-muted accent-obsidian"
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
      </div>
      )}

      {/* Mobile Sticky Bottom Negotiate CTA */}
      <div className="print:hidden fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-surface/95 px-4 py-3 backdrop-blur-sm lg:hidden">
        <button
          type="button"
          onClick={onOpenNegotiate}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-obsidian px-4 py-2.5 text-sm font-medium text-surface transition-colors duration-150 hover:bg-obsidian-hover"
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
      <footer className="border-t border-hairline bg-surface px-4 py-2.5 text-center text-xs leading-relaxed text-ink-muted">
        {lang === 'fr'
          ? 'Avertissement : ClauseGuard IA fournit une analyse informative et une aide à la rédaction contractuelle. Cet outil ne constitue pas un conseil juridique au sens de la loi du 31 décembre 1971 et ne remplace pas un avocat inscrit au barreau.'
          : 'Disclaimer: ClauseGuard IA provides informational contract analysis and drafting assistance. This tool does not constitute legal advice or legal representation and does not replace a licensed attorney.'}
      </footer>

      <div className="sr-only" role="status" aria-live="polite">
        {liveAnnouncement}
      </div>

      <ScoreMethodologyDrawer
        isOpen={isMethodologyOpen}
        lang={lang}
        breakdown={riskBreakdown}
        findings={report.findings}
        onClose={() => setIsMethodologyOpen(false)}
        onSelectFinding={handleJumpToCard}
      />

      <ShortcutsModal
        isOpen={isShortcutsOpen}
        lang={lang}
        onClose={() => setIsShortcutsOpen(false)}
      />
    </div>
  );
}
