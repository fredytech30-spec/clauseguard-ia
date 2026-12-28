'use client';

import React, { useMemo } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  EyeOff,
  FileText,
  Lock,
  Radio,
  X,
} from 'lucide-react';
import {
  buildStreamTimelineSteps,
  type AuditStreamState,
} from '@/lib/domain/audit-stream';
import type { Lang, RiskSeverity } from '@/lib/types';

export interface AuditWorkspaceSkeletonProps {
  lang: Lang;
  streamState: AuditStreamState;
  onCancel: () => void;
}

function getSeverityChip(severity: RiskSeverity) {
  switch (severity) {
    case 'CRITICAL':
      return {
        cls: 'border-critical-border bg-critical-surface text-critical',
        Icon: AlertOctagon,
      };
    case 'MEDIUM':
      return {
        cls: 'border-caution-border bg-caution-surface text-caution',
        Icon: AlertTriangle,
      };
    default:
      return {
        cls: 'border-safe-border bg-safe-surface text-safe',
        Icon: CheckCircle2,
      };
  }
}

/**
 * Mirror skeleton of `AuditWorkspace` paired with a live SSE event timeline.
 * Preserves the exact split-screen geometry to guarantee zero layout shift (CLS < 0.05).
 */
export function AuditWorkspaceSkeleton({
  lang,
  streamState,
  onCancel,
}: AuditWorkspaceSkeletonProps) {
  const timelineSteps = useMemo(
    () => buildStreamTimelineSteps(streamState, lang),
    [streamState, lang]
  );

  const liveScore = streamState.liveRiskScore;
  const completedCount = timelineSteps.filter((step) => step.status === 'done').length;

  return (
    <section
      aria-label={lang === 'fr' ? 'Analyse contractuelle en direct' : 'Live contract audit stream'}
      className="mx-auto max-w-7xl px-4 py-6 sm:px-6"
    >
      {/* Top Bar Mirror matching AuditWorkspace Header */}
      <div className="mb-6 rounded-xl border border-hairline bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-safe-border bg-safe-surface px-2.5 py-1 font-mono text-xs font-medium text-safe">
              <Radio className="h-3.5 w-3.5 motion-safe:animate-pulse" />
              <span>{lang === 'fr' ? 'Flux SSE actif' : 'Live SSE Stream'}</span>
            </span>

            <div className="min-w-0">
              <h1 className="truncate font-serif text-lg font-semibold text-obsidian sm:text-xl">
                {streamState.fileName || (lang === 'fr' ? 'Document en cours d’audit' : 'Auditing document')}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
                {streamState.zeroRetention && (
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Lock className="h-3.5 w-3.5 text-safe" />
                    <span>{lang === 'fr' ? 'Zéro rétention RAM' : 'Zero-Retention RAM'}</span>
                  </span>
                )}
                {streamState.redactPii && (
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <EyeOff className="h-3.5 w-3.5 text-ink-muted" />
                    <span>
                      {lang === 'fr'
                        ? `${streamState.redactedCount} PII masquée(s)`
                        : `${streamState.redactedCount} PII masked`}
                    </span>
                  </span>
                )}
                {streamState.paragraphCount > 0 && (
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <FileText className="h-3.5 w-3.5 text-ink-muted" />
                    <span>
                      {lang === 'fr'
                        ? `${streamState.paragraphCount} paragraphes • ${streamState.pageCount} p.`
                        : `${streamState.paragraphCount} paragraphs • ${streamState.pageCount} p.`}
                    </span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 self-start lg:self-auto">
            <div className="flex items-center gap-2 rounded-lg border border-hairline bg-alabaster px-3 py-2">
              <span className="font-mono text-xs text-ink-muted">
                {lang === 'fr' ? 'Score live' : 'Live score'}
              </span>
              <span className="font-serif text-lg font-semibold tabular-nums text-obsidian">
                {liveScore !== undefined ? `${Math.round(liveScore)}/100` : '—/100'}
              </span>
            </div>

            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-white px-3.5 py-2 text-xs font-medium text-obsidian transition-colors duration-150 hover:border-obsidian/40 hover:bg-stonebg/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian"
            >
              <X className="h-3.5 w-3.5" />
              <span>{lang === 'fr' ? 'Annuler' : 'Cancel'}</span>
            </button>
          </div>
        </div>

        {/* Live 4-Step SSE Timeline */}
        <ol
          role="status"
          aria-live="polite"
          aria-label={lang === 'fr' ? 'Progression de l’audit SSE' : 'SSE audit progress'}
          className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {timelineSteps.map((step, index) => {
            const isDone = step.status === 'done';
            const isActive = step.status === 'active';
            return (
              <li
                key={step.id}
                className={`rounded-lg border px-3 py-2.5 transition-colors duration-150 ${
                  isDone
                    ? 'border-safe-border bg-safe-surface/60'
                    : isActive
                      ? 'border-obsidian bg-alabaster'
                      : 'border-hairline bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold tabular-nums text-ink-muted">
                    0{index + 1}
                  </span>
                  {isDone ? (
                    <CheckCircle2 className="h-4 w-4 text-safe" strokeWidth={2.25} />
                  ) : isActive ? (
                    <span className="h-2.5 w-2.5 rounded-full bg-obsidian motion-safe:animate-pulse" />
                  ) : (
                    <span className="h-2.5 w-2.5 rounded-full border border-hairline" />
                  )}
                </div>
                <p className="mt-1.5 text-xs font-semibold text-obsidian">{step.label}</p>
                <p className="mt-0.5 min-h-[1rem] font-mono text-xs tabular-nums text-ink-secondary">
                  {step.detail ??
                    (isActive
                      ? lang === 'fr'
                        ? 'En cours…'
                        : 'Processing…'
                      : lang === 'fr'
                        ? 'En attente'
                        : 'Pending')}
                </p>
              </li>
            );
          })}
        </ol>

        <div className="mt-3 flex items-center justify-between text-xs text-ink-muted">
          <span className="font-mono tabular-nums">
            {lang === 'fr'
              ? `Étapes complétées : ${completedCount}/4`
              : `Completed stages: ${completedCount}/4`}
          </span>
          <span className="font-mono tabular-nums">
            {lang === 'fr'
              ? `${streamState.streamedFindings.length} clause(s) reçue(s)`
              : `${streamState.streamedFindings.length} finding(s) streamed`}
          </span>
        </div>
      </div>

      {/* Split-Screen Mirror Layout (Left: Findings Stream / Skeleton, Right: Document Skeleton) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column (5/12) — Live Findings + Mirror Card Skeletons */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-hairline bg-white p-5">
            <div className="h-4 w-40 rounded bg-stonebg motion-safe:animate-pulse" />
            <div className="mt-3 space-y-2">
              <div className="h-3.5 w-full rounded bg-stonebg motion-safe:animate-pulse" />
              <div className="h-3.5 w-5/6 rounded bg-stonebg motion-safe:animate-pulse" />
            </div>
          </div>

          {streamState.streamedFindings.map((finding) => {
            const chip = getSeverityChip(finding.severity);
            const SeverityIcon = chip.Icon;
            return (
              <article
                key={finding.id}
                className="rounded-xl border border-hairline bg-white p-4 transition-opacity duration-200"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-xs font-medium ${chip.cls}`}
                  >
                    <SeverityIcon className="h-3.5 w-3.5" />
                    <span>{finding.severity}</span>
                  </span>
                  <span className="font-mono text-xs tabular-nums text-ink-muted">
                    {finding.articleRef || `p.${finding.page}`}
                  </span>
                </div>
                <h2 className="mt-2 text-sm font-semibold text-obsidian">{finding.title}</h2>
                {finding.plainImpact && (
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-secondary">
                    {finding.plainImpact}
                  </p>
                )}
              </article>
            );
          })}

          {[0, 1, 2].slice(0, Math.max(1, 3 - streamState.streamedFindings.length)).map((slot) => (
            <div
              key={slot}
              aria-hidden="true"
              className="rounded-xl border border-hairline bg-white p-4"
            >
              <div className="flex items-center justify-between">
                <div className="h-5 w-20 rounded bg-stonebg motion-safe:animate-pulse" />
                <div className="h-4 w-16 rounded bg-stonebg motion-safe:animate-pulse" />
              </div>
              <div className="mt-3 h-4 w-3/4 rounded bg-stonebg motion-safe:animate-pulse" />
              <div className="mt-2 h-3.5 w-full rounded bg-stonebg motion-safe:animate-pulse" />
              <div className="mt-1.5 h-3.5 w-2/3 rounded bg-stonebg motion-safe:animate-pulse" />
            </div>
          ))}
        </div>

        {/* Right Column (7/12) — Source Document Mirror Skeleton */}
        <div
          aria-hidden="true"
          className="rounded-xl border border-hairline bg-white p-6 lg:col-span-7"
        >
          <div className="flex items-center justify-between border-b border-hairline pb-4">
            <div className="h-4 w-48 rounded bg-stonebg motion-safe:animate-pulse" />
            <div className="h-4 w-24 rounded bg-stonebg motion-safe:animate-pulse" />
          </div>

          <div className="mt-5 space-y-5">
            {[0, 1, 2, 3].map((block) => (
              <div key={block} className="space-y-2">
                <div className="h-3.5 w-32 rounded bg-stonebg motion-safe:animate-pulse" />
                <div className="h-3.5 w-full rounded bg-stonebg motion-safe:animate-pulse" />
                <div className="h-3.5 w-11/12 rounded bg-stonebg motion-safe:animate-pulse" />
                <div className="h-3.5 w-4/5 rounded bg-stonebg motion-safe:animate-pulse" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
