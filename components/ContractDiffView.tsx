'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Columns2,
  Copy,
  Crosshair,
  FileDiff,
  Rows3,
  Scale,
  TrendingDown,
} from 'lucide-react';
import {
  buildV2ContractText,
  computeContractRedlineComparison,
  type ClauseRedlineDiff,
  type DiffToken,
} from '@/lib/domain/diff-engine';
import type { AuditReport, Lang, RiskFinding, RiskSeverity } from '@/lib/types';
import { useToast } from '@/components/ToastProvider';

export interface ContractDiffViewProps {
  lang: Lang;
  report: AuditReport;
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onSelectMany?: (ids: string[]) => void;
  onLocateFinding: (finding: RiskFinding) => void;
  onOpenNegotiate: () => void;
  onBackToAudit: () => void;
}

type DiffLayoutMode = 'split' | 'unified';

function getSeverityBadge(severity: RiskSeverity) {
  switch (severity) {
    case 'CRITICAL':
      return {
        cls: 'border-critical-border bg-critical-surface text-critical',
        icon: AlertOctagon,
      };
    case 'MEDIUM':
      return {
        cls: 'border-caution-border bg-caution-surface text-caution',
        icon: AlertTriangle,
      };
    case 'INFO':
      return {
        cls: 'border-safe-border bg-safe-surface text-safe',
        icon: CheckCircle2,
      };
  }
}

function getScoreBadgeClass(score: number): string {
  if (score >= 70) return 'border-critical-border bg-critical-surface text-critical';
  if (score >= 40) return 'border-caution-border bg-caution-surface text-caution';
  return 'border-safe-border bg-safe-surface text-safe';
}

function renderOriginalSide(tokens: readonly DiffToken[]) {
  return tokens.map((token, index) => {
    if (token.op === 'insert') return null;
    if (token.op === 'delete') {
      return (
        <del
          key={index}
          className="rounded-sm bg-critical-surface px-0.5 text-critical-strong line-through decoration-critical/70"
        >
          {token.text}
        </del>
      );
    }
    return <span key={index}>{token.text}</span>;
  });
}

function renderProposedSide(tokens: readonly DiffToken[]) {
  return tokens.map((token, index) => {
    if (token.op === 'delete') return null;
    if (token.op === 'insert') {
      return (
        <ins
          key={index}
          className="rounded-sm bg-safe-surface px-0.5 font-medium text-safe-strong no-underline"
        >
          {token.text}
        </ins>
      );
    }
    return <span key={index}>{token.text}</span>;
  });
}

function renderUnifiedDiff(tokens: readonly DiffToken[]) {
  return tokens.map((token, index) => {
    if (token.op === 'delete') {
      return (
        <del
          key={index}
          className="rounded-sm bg-critical-surface px-0.5 text-critical-strong line-through decoration-critical/70"
        >
          {token.text}
        </del>
      );
    }
    if (token.op === 'insert') {
      return (
        <ins
          key={index}
          className="rounded-sm bg-safe-surface px-0.5 font-medium text-safe-strong no-underline"
        >
          {token.text}
        </ins>
      );
    }
    return <span key={index}>{token.text}</span>;
  });
}

export function ContractDiffView({
  lang,
  report,
  selectedIds,
  onToggleSelect,
  onSelectMany,
  onLocateFinding,
  onOpenNegotiate,
  onBackToAudit,
}: ContractDiffViewProps) {
  const [layoutMode, setLayoutMode] = useState<DiffLayoutMode>('split');
  const [showOnlyApplied, setShowOnlyApplied] = useState<boolean>(false);
  const [copiedV2, setCopiedV2] = useState<boolean>(false);
  const toast = useToast();

  const comparison = useMemo(
    () => computeContractRedlineComparison(report, selectedIds),
    [report, selectedIds]
  );

  const findingById = useMemo(() => {
    const map = new Map<string, RiskFinding>();
    for (const f of report.findings) {
      map.set(f.id, f);
    }
    return map;
  }, [report.findings]);

  const visibleClauses: ClauseRedlineDiff[] = useMemo(() => {
    if (!showOnlyApplied) return comparison.clauses;
    const selectedSet = new Set(selectedIds);
    return comparison.clauses.filter((c) => selectedSet.has(c.findingId));
  }, [comparison.clauses, selectedIds, showOnlyApplied]);

  const handleCopyV2 = async () => {
    const v2Text = buildV2ContractText(report, selectedIds);
    try {
      await navigator.clipboard.writeText(v2Text);
    } catch {
      const area = document.createElement('textarea');
      area.value = v2Text;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
    }
    setCopiedV2(true);
    toast.success(
      lang === 'fr'
        ? `Version V2 copiée (${comparison.appliedCount} redline${comparison.appliedCount > 1 ? 's' : ''} appliquée${comparison.appliedCount > 1 ? 's' : ''}).`
        : `V2 contract copied (${comparison.appliedCount} redline${comparison.appliedCount === 1 ? '' : 's'} applied).`
    );
    window.setTimeout(() => setCopiedV2(false), 2000);
  };

  const handleSelectAllRisks = () => {
    const riskIds = report.findings
      .filter((f) => f.severity === 'CRITICAL' || f.severity === 'MEDIUM')
      .map((f) => f.id);
    if (onSelectMany) {
      onSelectMany(riskIds);
    } else {
      for (const id of riskIds) {
        if (!selectedIds.includes(id)) onToggleSelect(id);
      }
    }
  };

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
    <section
      aria-label={lang === 'fr' ? 'Comparatif Redline V1 vs V2' : 'V1 vs V2 Redline Comparison'}
      className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 pb-24 sm:px-6 lg:pb-10"
    >
      {/* Score Delta & Telemetry Summary Card */}
      <div className="rounded-xl border border-hairline bg-surface p-5">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          {/* V1 -> V2 Risk Score Delta */}
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-3">
              <div className="rounded-lg border border-hairline bg-alabaster px-3.5 py-2 text-center">
                <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  {lang === 'fr' ? 'Score V1' : 'V1 Score'}
                </div>
                <div className="mt-0.5 flex items-baseline justify-center gap-1">
                  <span className="font-serif text-2xl font-bold text-obsidian tabular-nums">
                    {comparison.beforeScore}
                  </span>
                  <span className="font-mono text-xs text-ink-muted tabular-nums">/100</span>
                </div>
              </div>

              <ArrowRight className="h-4 w-4 text-ink-muted" aria-hidden="true" />

              <div className="rounded-lg border border-hairline bg-alabaster px-3.5 py-2 text-center">
                <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  {lang === 'fr' ? 'Score V2 projeté' : 'Projected V2'}
                </div>
                <div className="mt-0.5 flex items-baseline justify-center gap-1">
                  <span
                    className={`rounded border px-1.5 py-0.5 font-serif text-xl font-bold tabular-nums ${getScoreBadgeClass(
                      comparison.afterScore
                    )}`}
                  >
                    {comparison.afterScore}
                  </span>
                  <span className="font-mono text-xs text-ink-muted tabular-nums">/100</span>
                </div>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-mono text-xs font-semibold tabular-nums ${
                    comparison.scoreDelta < 0
                      ? 'border-safe-border bg-safe-surface text-safe'
                      : 'border-hairline bg-stonebg text-ink-secondary'
                  }`}
                >
                  <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                  {comparison.scoreDelta < 0
                    ? `${comparison.scoreDelta} pts`
                    : '0 pts'}
                </span>

                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {comparison.appliedCount}/{report.findings.length}{' '}
                  {lang === 'fr' ? 'redlines actives' : 'active redlines'}
                </span>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums">
                <span className="text-safe">
                  +{comparison.totalAddedWords}{' '}
                  {lang === 'fr' ? 'mots ajoutés' : 'words added'}
                </span>
                <span aria-hidden="true" className="text-ink-muted">
                  ·
                </span>
                <span className="text-critical">
                  -{comparison.totalRemovedWords}{' '}
                  {lang === 'fr' ? 'mots supprimés' : 'words removed'}
                </span>
              </div>
            </div>
          </div>

          {/* Controls: Split/Unified Switcher + Filter + Copy V2 */}
          <div className="no-print flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label={lang === 'fr' ? 'Mode d’affichage du diff' : 'Diff layout mode'}
              className="inline-flex rounded-md border border-hairline bg-stonebg p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={layoutMode === 'split'}
                onClick={() => setLayoutMode('split')}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
                  layoutMode === 'split'
                    ? 'bg-surface text-obsidian shadow-sm'
                    : 'text-ink-subtle hover:text-obsidian'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{lang === 'fr' ? 'Côte à côte' : 'Side-by-Side'}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={layoutMode === 'unified'}
                onClick={() => setLayoutMode('unified')}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
                  layoutMode === 'unified'
                    ? 'bg-surface text-obsidian shadow-sm'
                    : 'text-ink-subtle hover:text-obsidian'
                }`}
              >
                <Rows3 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{lang === 'fr' ? 'Unifié' : 'Unified'}</span>
              </button>
            </div>

            <button
              type="button"
              aria-pressed={showOnlyApplied}
              onClick={() => setShowOnlyApplied((prev) => !prev)}
              className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
                showOnlyApplied
                  ? 'border-obsidian bg-obsidian text-surface'
                  : 'border-hairline bg-surface text-ink-secondary hover:bg-stonebg'
              }`}
            >
              {lang === 'fr' ? 'Uniquement appliquées' : 'Applied only'}
            </button>

            <button
              type="button"
              onClick={handleSelectAllRisks}
              className="rounded-md border border-hairline bg-surface px-2.5 py-1.5 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
            >
              {lang === 'fr' ? 'Appliquer tous les risques' : 'Apply all risks'}
            </button>

            <button
              type="button"
              onClick={handleCopyV2}
              className="inline-flex items-center gap-1.5 rounded-md bg-obsidian px-3 py-1.5 text-xs font-medium text-surface transition-colors duration-150 hover:bg-obsidian-hover"
            >
              {copiedV2 ? (
                <>
                  <Check className="h-3.5 w-3.5 text-safe-on-dark" aria-hidden="true" />
                  <span>{lang === 'fr' ? 'V2 copiée' : 'V2 Copied'}</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{lang === 'fr' ? 'Copier le contrat V2' : 'Copy V2 Contract'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Empty State or Clause-by-Clause Word-Level Redline Cards */}
      {visibleClauses.length === 0 ? (
        <div className="mt-6 rounded-xl border border-hairline bg-surface px-6 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-hairline bg-alabaster text-ink-muted">
            <FileDiff className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-obsidian">
            {showOnlyApplied
              ? lang === 'fr'
                ? 'Aucune redline sélectionnée pour la V2'
                : 'No redlines selected for V2'
              : lang === 'fr'
                ? 'Aucune modification contractuelle à comparer'
                : 'No contractual redlines to compare'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-ink-muted">
            {showOnlyApplied
              ? lang === 'fr'
                ? 'Activez une ou plusieurs clauses critiques pour prévisualiser leur impact sur le score de risque V2.'
                : 'Select one or more risk clauses to preview their impact on your projected V2 risk score.'
              : lang === 'fr'
                ? 'Retournez à l’audit split-screen pour inspecter le document source indexé.'
                : 'Return to the split-screen audit to inspect the indexed source document.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {showOnlyApplied ? (
              <button
                type="button"
                onClick={() => setShowOnlyApplied(false)}
                className="rounded-md bg-obsidian px-4 py-2 text-xs font-medium text-surface transition-colors duration-150 hover:bg-obsidian-hover"
              >
                {lang === 'fr' ? 'Afficher toutes les clauses' : 'Show all clauses'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onBackToAudit}
                className="rounded-md bg-obsidian px-4 py-2 text-xs font-medium text-surface transition-colors duration-150 hover:bg-obsidian-hover"
              >
                {lang === 'fr' ? 'Retour à l’audit' : 'Back to Audit'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          {visibleClauses.map((clause) => {
            const sev = getSeverityBadge(clause.severity);
            const SevIcon = sev.icon;
            const isApplied = selectedIds.includes(clause.findingId);
            const finding = findingById.get(clause.findingId);

            return (
              <article
                key={clause.findingId}
                className={`overflow-hidden rounded-xl border bg-surface transition-colors duration-150 ${
                  isApplied ? 'border-obsidian/40' : 'border-hairline'
                }`}
              >
                {/* Clause Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-alabaster px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-semibold ${sev.cls}`}
                    >
                      <SevIcon className="h-3 w-3" aria-hidden="true" />
                      {severityLabel(clause.severity)}
                    </span>

                    <span className="rounded border border-hairline bg-surface px-1.5 py-0.5 font-mono text-xs font-medium text-obsidian">
                      {clause.articleRef}
                    </span>

                    <h3 className="text-sm font-semibold text-obsidian">{clause.title}</h3>

                    <span className="font-mono text-xs text-ink-muted tabular-nums">
                      P.{clause.page} · §{clause.paragraph}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {clause.estimatedPointsSaved > 0 && (
                      <span className="rounded border border-safe-border bg-safe-surface px-2 py-0.5 font-mono text-xs font-semibold text-safe tabular-nums">
                        -{clause.estimatedPointsSaved} pts
                      </span>
                    )}

                    <span className="font-mono text-xs text-ink-muted tabular-nums">
                      <span className="text-safe">+{clause.diff.stats.addedWords}</span>
                      {' / '}
                      <span className="text-critical">-{clause.diff.stats.removedWords}</span>
                    </span>

                    {finding && (
                      <button
                        type="button"
                        onClick={() => onLocateFinding(finding)}
                        className="no-print inline-flex items-center gap-1 rounded-md border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
                      >
                        <Crosshair className="h-3 w-3 text-ink-subtle" aria-hidden="true" />
                        <span>{lang === 'fr' ? 'Source' : 'Source'}</span>
                      </button>
                    )}

                    <label className="no-print inline-flex cursor-pointer select-none items-center gap-1.5 text-xs font-medium text-obsidian">
                      <input
                        type="checkbox"
                        checked={isApplied}
                        onChange={() => onToggleSelect(clause.findingId)}
                        className="h-4 w-4 rounded border-border-input accent-obsidian"
                      />
                      <span>{lang === 'fr' ? 'Inclure en V2' : 'Apply to V2'}</span>
                    </label>
                  </div>
                </div>

                {/* Diff Body */}
                {layoutMode === 'split' ? (
                  <div className="grid grid-cols-1 divide-y divide-hairline md:grid-cols-2 md:divide-x md:divide-y-0">
                    {/* Left: V1 Original */}
                    <div className="bg-critical-surface/25 p-4">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-critical">
                          {lang === 'fr' ? 'V1 · Rédaction actuelle' : 'V1 · Current Wording'}
                        </span>
                        <span className="font-mono text-xs text-critical-strong tabular-nums">
                          -{clause.diff.stats.removedWords}{' '}
                          {lang === 'fr' ? 'mots' : 'words'}
                        </span>
                      </div>
                      {clause.isMissingClause ? (
                        <p className="text-xs italic text-ink-muted">
                          {lang === 'fr'
                            ? 'Clause absente du contrat V1 — ajout recommandé en V2.'
                            : 'Clause absent from V1 contract — addition recommended in V2.'}
                        </p>
                      ) : (
                        <p className="text-sm leading-relaxed text-obsidian">
                          {renderOriginalSide(clause.diff.tokens)}
                        </p>
                      )}
                    </div>

                    {/* Right: V2 Proposed Redline */}
                    <div className="bg-safe-surface/35 p-4">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-safe">
                          {lang === 'fr' ? 'V2 · Contre-proposition (Redline)' : 'V2 · Proposed Redline'}
                        </span>
                        <span className="font-mono text-xs text-safe-strong tabular-nums">
                          +{clause.diff.stats.addedWords}{' '}
                          {lang === 'fr' ? 'mots' : 'words'}
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed text-obsidian">
                        {renderProposedSide(clause.diff.tokens)}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        {lang === 'fr' ? 'Diff unifié mot-à-mot (V1 → V2)' : 'Unified Word-by-Word Diff (V1 → V2)'}
                      </span>
                      <span className="font-mono text-xs text-ink-muted tabular-nums">
                        {Math.round(clause.diff.stats.changeRatio * 100)}%{' '}
                        {lang === 'fr' ? 'modifié' : 'changed'}
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed text-obsidian">
                      {renderUnifiedDiff(clause.diff.tokens)}
                    </p>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Bottom Action Strip */}
      <div className="no-print mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-surface px-5 py-4">
        <p className="text-xs text-ink-secondary">
          {lang === 'fr'
            ? 'Prêt à envoyer ces modifications à votre contrepartie ? Générez l’email structuré avec vos redlines sélectionnées.'
            : 'Ready to send these changes to the counterparty? Generate a structured negotiation email with your selected redlines.'}
        </p>
        <button
          type="button"
          onClick={onOpenNegotiate}
          className="inline-flex items-center gap-2 rounded-md bg-obsidian px-4 py-2 text-xs font-medium text-surface transition-colors duration-150 hover:bg-obsidian-hover"
        >
          <Scale className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="tabular-nums">
            {lang === 'fr'
              ? `Composer l’email (${selectedIds.length})`
              : `Compose Email (${selectedIds.length})`}
          </span>
        </button>
      </div>
    </section>
  );
}
