'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Calculator,
  CheckCircle2,
  Layers,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  buildCategoryTelemetryRows,
  buildMethodologySummary,
  CATEGORY_METADATA,
  type CategoryTelemetryRow,
  type TelemetryTone,
} from '@/lib/domain/risk-scorer';
import type {
  Lang,
  RiskCategory,
  RiskFinding,
  RiskScoreBreakdown,
  RiskSeverity,
} from '@/lib/types';

export interface RiskTelemetryPanelProps {
  lang: Lang;
  breakdown: RiskScoreBreakdown;
  findings: readonly RiskFinding[];
  activeCategory: RiskCategory | 'ALL';
  isMethodologyOpen: boolean;
  onSelectCategory: (category: RiskCategory | 'ALL') => void;
  onOpenMethodology: () => void;
  onSelectFinding?: (finding: RiskFinding) => void;
}

export interface ScoreMethodologyDrawerProps {
  isOpen: boolean;
  lang: Lang;
  breakdown: RiskScoreBreakdown;
  findings: readonly RiskFinding[];
  onClose: () => void;
  onSelectFinding?: (finding: RiskFinding) => void;
}

interface ToneStyle {
  barClass: string;
  badgeClass: string;
  scoreTextClass: string;
}

function getToneStyle(tone: TelemetryTone): ToneStyle {
  switch (tone) {
    case 'critical':
      return {
        barClass: 'bg-critical',
        badgeClass: 'border-critical-border bg-critical-surface text-critical',
        scoreTextClass: 'text-critical',
      };
    case 'caution':
      return {
        barClass: 'bg-caution',
        badgeClass: 'border-caution-border bg-caution-surface text-caution',
        scoreTextClass: 'text-caution',
      };
    case 'safe':
      return {
        barClass: 'bg-safe',
        badgeClass: 'border-safe-border bg-safe-surface text-safe',
        scoreTextClass: 'text-safe',
      };
    case 'neutral':
    default:
      return {
        barClass: 'bg-hairline-strong',
        badgeClass: 'border-hairline bg-stonebg text-ink-muted',
        scoreTextClass: 'text-ink-muted',
      };
  }
}

function getSeverityBadgeClass(severity: RiskSeverity): string {
  switch (severity) {
    case 'CRITICAL':
      return 'border-critical-border bg-critical-surface text-critical';
    case 'MEDIUM':
      return 'border-caution-border bg-caution-surface text-caution';
    case 'INFO':
      return 'border-safe-border bg-safe-surface text-safe';
  }
}

function getSeverityLabel(severity: RiskSeverity, lang: Lang): string {
  if (lang === 'fr') {
    if (severity === 'CRITICAL') return 'Critique';
    if (severity === 'MEDIUM') return 'Vigilance';
    return 'Conforme';
  }
  if (severity === 'CRITICAL') return 'Critical';
  if (severity === 'MEDIUM') return 'Caution';
  return 'Compliant';
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector = [
    'button:not([disabled])',
    'a[href]',
    'input:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(', ');
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => el.offsetParent !== null || el.getClientRects().length > 0
  );
}

export function ScoreMethodologyDrawer({
  isOpen,
  lang,
  breakdown,
  findings,
  onClose,
  onSelectFinding,
}: ScoreMethodologyDrawerProps) {
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const methodology = useMemo(
    () => buildMethodologySummary(breakdown, lang),
    [breakdown, lang]
  );

  const findingsById = useMemo(() => {
    const map = new Map<string, RiskFinding>();
    for (const f of findings) {
      map.set(f.id, f);
    }
    return map;
  }, [findings]);

  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const frame = window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      if (previousFocusRef.current && document.contains(previousFocusRef.current)) {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }

    if (event.key === 'Tab' && drawerRef.current) {
      const focusable = getFocusableElements(drawerRef.current);
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey) {
        if (
          document.activeElement === first ||
          !drawerRef.current.contains(document.activeElement)
        ) {
          event.preventDefault();
          last.focus();
        }
      } else if (
        document.activeElement === last ||
        !drawerRef.current.contains(document.activeElement)
      ) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  return (
    <div
      className="print:hidden fixed inset-0 z-50 flex justify-end bg-obsidian/45 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="risk-methodology-title"
        aria-describedby="risk-methodology-desc"
        className="animate-drawer-enter flex h-full w-full max-w-lg flex-col border-l border-hairline bg-surface shadow-2xl"
      >
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b border-hairline bg-alabaster px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 shrink-0 text-obsidian" aria-hidden="true" />
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
                {methodology.methodologyVersion}
              </span>
            </div>
            <h2
              id="risk-methodology-title"
              className="mt-1 text-base font-semibold tracking-tight text-obsidian"
            >
              {lang === 'fr' ? 'Méthodologie du Score' : 'Scoring Methodology'}
            </h2>
            <p id="risk-methodology-desc" className="mt-0.5 text-xs text-ink-subtle">
              {lang === 'fr'
                ? 'Calcul déterministe pondéré par catégorie juridique et rendement marginal décroissant.'
                : 'Deterministic model weighted by legal domain with diminishing marginal returns.'}
            </p>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={lang === 'fr' ? 'Fermer la méthodologie' : 'Close methodology drawer'}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-hairline bg-surface text-obsidian transition-colors duration-150 hover:bg-stonebg"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {/* 1. Live Audit Equation */}
          <section aria-labelledby="methodology-equation-heading">
            <h3
              id="methodology-equation-heading"
              className="text-xs font-semibold uppercase tracking-wider text-ink-muted"
            >
              {lang === 'fr'
                ? 'Traçabilité du score de ce contrat'
                : 'Live Contract Score Audit Trail'}
            </h3>
            <div className="mt-2 rounded-lg border border-hairline bg-alabaster p-3.5">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-md border border-hairline bg-surface px-2.5 py-2">
                  <div className="text-xs text-ink-subtle">
                    {lang === 'fr' ? 'Base' : 'Baseline'}
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-obsidian tabular-nums">
                    {methodology.baselineScore}
                  </div>
                </div>
                <div className="rounded-md border border-hairline bg-surface px-2.5 py-2">
                  <div className="text-xs text-ink-subtle">
                    {lang === 'fr' ? 'Pénalités' : 'Penalties'}
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-obsidian tabular-nums">
                    +{methodology.rawPenaltyPoints.toFixed(1)}
                  </div>
                </div>
                <div className="rounded-md border border-hairline bg-surface px-2.5 py-2">
                  <div className="text-xs text-ink-subtle">
                    {lang === 'fr' ? 'Score final' : 'Final Score'}
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-obsidian tabular-nums">
                    {methodology.overallScore} / 100
                  </div>
                </div>
              </div>

              <p className="mt-2.5 text-xs leading-relaxed text-ink-secondary tabular-nums">
                {methodology.hasFindings
                  ? lang === 'fr'
                    ? `Formule : ${methodology.baselineScore} + ${methodology.rawPenaltyPoints.toFixed(1)} = ${methodology.unclampedScore}${methodology.clamped ? ` (borné entre ${methodology.minActiveScore} et ${methodology.maxRiskScore} → ${methodology.overallScore})` : ''}.`
                    : `Formula: ${methodology.baselineScore} + ${methodology.rawPenaltyPoints.toFixed(1)} = ${methodology.unclampedScore}${methodology.clamped ? ` (clamped to ${methodology.minActiveScore}–${methodology.maxRiskScore} → ${methodology.overallScore})` : ''}.`
                  : lang === 'fr'
                    ? `Aucune clause à risque détectée : score de base propre de ${methodology.overallScore}/100.`
                    : `No risk clauses detected: clean baseline score of ${methodology.overallScore}/100.`}
              </p>
            </div>
          </section>

          {/* 2. Top Risk Drivers */}
          <section aria-labelledby="methodology-drivers-heading">
            <h3
              id="methodology-drivers-heading"
              className="text-xs font-semibold uppercase tracking-wider text-ink-muted"
            >
              {lang === 'fr'
                ? 'Facteurs contributeurs du contrat'
                : 'Contract Score Contributors'}
            </h3>
            {breakdown.topDrivers.length === 0 ? (
              <div className="mt-2 flex items-center gap-2.5 rounded-lg border border-safe-border bg-safe-surface px-3.5 py-3 text-xs text-safe">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {lang === 'fr'
                    ? 'Aucune clause pénalisante active sur ce document.'
                    : 'No penalty-bearing clauses detected in this contract.'}
                </span>
              </div>
            ) : (
              <ul className="mt-2 space-y-2">
                {breakdown.topDrivers.slice(0, 6).map((driver) => {
                  const catLabel = CATEGORY_METADATA[driver.category].shortLabel[lang];
                  const targetFinding = findingsById.get(driver.findingId);
                  return (
                    <li
                      key={driver.findingId}
                      className="rounded-lg border border-hairline bg-surface p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-xs font-semibold ${getSeverityBadgeClass(
                                driver.severity
                              )}`}
                            >
                              {getSeverityLabel(driver.severity, lang)}
                            </span>
                            <span className="rounded border border-hairline bg-alabaster px-1.5 py-0.5 text-xs font-medium text-ink-secondary">
                              {catLabel}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs font-semibold text-obsidian">
                            {driver.title}
                          </p>
                          <p className="mt-0.5 font-mono text-xs text-ink-muted tabular-nums">
                            {driver.basePoints} pts × {driver.categoryWeight.toFixed(2)} ×{' '}
                            {driver.diminishingFactor.toFixed(2)} = +
                            {driver.weightedPoints.toFixed(1)} pts
                          </p>
                        </div>

                        {onSelectFinding && targetFinding && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectFinding(targetFinding);
                              onClose();
                            }}
                            className="inline-flex shrink-0 items-center gap-1 rounded border border-hairline bg-alabaster px-2 py-1 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
                          >
                            <span>{lang === 'fr' ? 'Voir' : 'Inspect'}</span>
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* 3. Severity Base Points & Diminishing Returns */}
          <section aria-labelledby="methodology-rules-heading">
            <h3
              id="methodology-rules-heading"
              className="text-xs font-semibold uppercase tracking-wider text-ink-muted"
            >
              {lang === 'fr'
                ? 'Barème de sévérité & facteur d’atténuation'
                : 'Severity Base Points & Diminishing Returns'}
            </h3>
            <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-lg border border-hairline bg-alabaster p-3">
                <div className="text-xs font-semibold text-obsidian">
                  {lang === 'fr' ? 'Points de base' : 'Base Severity Points'}
                </div>
                <dl className="mt-2 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <dt className="font-medium text-critical">
                      {getSeverityLabel('CRITICAL', lang)}
                    </dt>
                    <dd className="font-mono font-semibold text-obsidian tabular-nums">
                      {methodology.severityPoints.CRITICAL} pts
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="font-medium text-caution">
                      {getSeverityLabel('MEDIUM', lang)}
                    </dt>
                    <dd className="font-mono font-semibold text-obsidian tabular-nums">
                      {methodology.severityPoints.MEDIUM} pts
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="font-medium text-safe">
                      {getSeverityLabel('INFO', lang)}
                    </dt>
                    <dd className="font-mono font-semibold text-obsidian tabular-nums">
                      {methodology.severityPoints.INFO} pts
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-lg border border-hairline bg-alabaster p-3">
                <div className="text-xs font-semibold text-obsidian">
                  {lang === 'fr' ? 'Rendement décroissant' : 'Diminishing Multiplier'}
                </div>
                <dl className="mt-2 space-y-1.5 text-xs">
                  {methodology.diminishingSchedule.map((item) => (
                    <div
                      key={item.occurrenceLabel}
                      className="flex items-center justify-between gap-2"
                    >
                      <dt className="text-ink-secondary">{item.occurrenceLabel}</dt>
                      <dd className="font-mono font-semibold text-obsidian tabular-nums">
                        ×{item.multiplier.toFixed(2)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          </section>

          {/* 4. 6 Legal Category Weights */}
          <section aria-labelledby="methodology-weights-heading">
            <h3
              id="methodology-weights-heading"
              className="text-xs font-semibold uppercase tracking-wider text-ink-muted"
            >
              {lang === 'fr'
                ? 'Pondération des 6 domaines juridiques'
                : '6 Legal Domain Weights'}
            </h3>
            <div className="mt-2 divide-y divide-hairline rounded-lg border border-hairline bg-surface">
              {methodology.categoryWeights.map((item) => (
                <div key={item.category} className="px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-obsidian">{item.label}</span>
                    <span className="font-mono text-xs font-semibold text-obsidian tabular-nums">
                      ×{item.weight.toFixed(2)} ({item.weightSharePct}%)
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-subtle">
                    {item.rationale}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* 5. Risk Threshold Legend */}
          <section aria-labelledby="methodology-thresholds-heading">
            <h3
              id="methodology-thresholds-heading"
              className="text-xs font-semibold uppercase tracking-wider text-ink-muted"
            >
              {lang === 'fr' ? 'Seuils d’interprétation' : 'Interpretation Thresholds'}
            </h3>
            <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-md border border-safe-border bg-safe-surface px-2.5 py-2">
                <div className="font-mono font-semibold text-safe tabular-nums">0 – 39</div>
                <div className="mt-0.5 font-medium text-obsidian">
                  {lang === 'fr' ? 'Risque maîtrisé' : 'Low Risk'}
                </div>
              </div>
              <div className="rounded-md border border-caution-border bg-caution-surface px-2.5 py-2">
                <div className="font-mono font-semibold text-caution tabular-nums">40 – 69</div>
                <div className="mt-0.5 font-medium text-obsidian">
                  {lang === 'fr' ? 'Risque modéré' : 'Moderate Risk'}
                </div>
              </div>
              <div className="rounded-md border border-critical-border bg-critical-surface px-2.5 py-2">
                <div className="font-mono font-semibold text-critical tabular-nums">70 – 100</div>
                <div className="mt-0.5 font-medium text-obsidian">
                  {lang === 'fr' ? 'Risque élevé' : 'High Risk'}
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export function RiskTelemetryPanel({
  lang,
  breakdown,
  findings,
  activeCategory,
  isMethodologyOpen,
  onSelectCategory,
  onOpenMethodology,
  onSelectFinding,
}: RiskTelemetryPanelProps) {
  const rows = useMemo(
    () => buildCategoryTelemetryRows(breakdown, lang),
    [breakdown, lang]
  );

  const activeCategoryCount = useMemo(
    () => rows.filter((r) => r.isActive).length,
    [rows]
  );

  const topDriverFinding = useMemo(() => {
    const first = breakdown.topDrivers[0];
    if (!first) return undefined;
    return findings.find((f) => f.id === first.findingId);
  }, [breakdown.topDrivers, findings]);

  const handleToggleCategory = (row: CategoryTelemetryRow) => {
    if (!row.isActive) return;
    onSelectCategory(activeCategory === row.category ? 'ALL' : row.category);
  };

  return (
    <section
      aria-label={
        lang === 'fr'
          ? 'Télémétrie des risques par catégorie juridique'
          : 'Legal category risk telemetry'
      }
      className="mt-4 rounded-lg border border-hairline bg-surface p-4 sm:p-5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-obsidian" aria-hidden="true" />
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-obsidian">
              {lang === 'fr'
                ? 'Télémétrie par catégorie juridique'
                : 'Risk Telemetry by Legal Category'}
            </h2>
            <p className="text-xs text-ink-subtle tabular-nums">
              {activeCategoryCount > 0
                ? lang === 'fr'
                  ? `${activeCategoryCount} / 6 domaines exposés · Cliquer pour filtrer`
                  : `${activeCategoryCount} / 6 exposed domains · Click to filter`
                : lang === 'fr'
                  ? '6 domaines juridiques analysés · Exposition nulle'
                  : '6 legal domains analyzed · Zero exposure'}
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={isMethodologyOpen}
          onClick={onOpenMethodology}
          className="print:hidden inline-flex items-center gap-1.5 rounded-md border border-hairline bg-alabaster px-2.5 py-1.5 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
        >
          <BookOpen className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
          <span>
            {lang === 'fr' ? 'Méthodologie du Score' : 'Scoring Methodology'}
          </span>
        </button>
      </div>

      {/* Category Bars */}
      <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {rows.map((row) => {
          const toneStyle = getToneStyle(row.tone);
          const isSelected = activeCategory === row.category;

          return (
            <button
              key={row.category}
              type="button"
              disabled={!row.isActive}
              aria-pressed={isSelected}
              onClick={() => handleToggleCategory(row)}
              title={row.rationale}
              className={`group flex flex-col rounded-md border px-3 py-2.5 text-left transition-colors duration-150 ${
                isSelected
                  ? 'border-obsidian bg-alabaster ring-1 ring-obsidian'
                  : row.isActive
                    ? 'border-hairline bg-surface hover:border-hairline-strong hover:bg-alabaster'
                    : 'cursor-default border-hairline bg-alabaster'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-xs font-semibold text-obsidian">
                    {row.shortLabel}
                  </span>
                  <span className="rounded border border-hairline bg-stonebg px-1.5 py-0.5 font-mono text-xs text-ink-muted tabular-nums">
                    ×{row.weight.toFixed(2)}
                  </span>
                </div>

                <span
                  className={`font-mono text-xs font-semibold tabular-nums ${toneStyle.scoreTextClass}`}
                >
                  {row.isActive ? `${row.contributionSharePct}%` : '0%'}
                </span>
              </div>

              {/* Progress Bar */}
              <div
                role="meter"
                aria-label={`${row.label}: ${row.score}/100`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={row.score}
                className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stonebg"
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-200 ${toneStyle.barClass}`}
                  style={{ width: `${row.score}%` }}
                />
              </div>

              {/* Footer Telemetry Meta */}
              <div className="mt-2 flex w-full items-center justify-between gap-2 text-xs text-ink-subtle tabular-nums">
                {row.isActive ? (
                  <>
                    <span>
                      {row.findingCount}{' '}
                      {lang === 'fr'
                        ? row.findingCount > 1
                          ? 'clauses'
                          : 'clause'
                        : row.findingCount > 1
                          ? 'findings'
                          : 'finding'}
                      {row.criticalCount > 0 && (
                        <span className="ml-1 font-medium text-critical">
                          ({row.criticalCount} crit.)
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-ink-muted">
                      +{row.contributionPoints.toFixed(1)} pts
                    </span>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1 text-ink-muted">
                    <Layers className="h-3 w-3" aria-hidden="true" />
                    {lang === 'fr' ? 'Aucune alerte' : 'No alerts'}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Summary Driver Strip */}
      {breakdown.topDrivers.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-hairline bg-alabaster px-3 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2 text-ink-secondary">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-obsidian" aria-hidden="true" />
            <span className="truncate">
              <strong className="font-semibold text-obsidian">
                {lang === 'fr' ? 'Principal facteur :' : 'Top driver:'}
              </strong>{' '}
              {breakdown.topDrivers[0].title}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-obsidian tabular-nums">
              +{breakdown.topDrivers[0].weightedPoints.toFixed(1)} pts
            </span>
            {onSelectFinding && topDriverFinding && (
              <button
                type="button"
                onClick={() => onSelectFinding(topDriverFinding)}
                className="print:hidden inline-flex items-center gap-1 rounded border border-hairline bg-surface px-2 py-0.5 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
              >
                <span>{lang === 'fr' ? 'Voir' : 'Inspect'}</span>
                <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-2 rounded-md border border-safe-border bg-safe-surface px-3 py-2 text-xs text-safe">
          <Activity className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {lang === 'fr'
              ? 'Profil équilibré sur les 6 axes juridiques.'
              : 'Balanced risk profile across all 6 legal domains.'}
          </span>
        </div>
      )}
    </section>
  );
}
