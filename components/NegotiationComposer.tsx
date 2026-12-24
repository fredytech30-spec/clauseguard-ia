'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Mail,
  Printer,
  RotateCcw,
  Scale,
} from 'lucide-react';
import { generateNegotiationEmail } from '@/lib/services/negotiation-service';
import type {
  AuditReport,
  Lang,
  NegotiationTone,
  RiskFinding,
  RiskSeverity,
} from '@/lib/types';

interface NegotiationComposerProps {
  lang: Lang;
  report: AuditReport;
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onBack: () => void;
}

const TONES: Array<{
  id: NegotiationTone;
  labelFr: string;
  labelEn: string;
  descFr: string;
  descEn: string;
}> = [
  {
    id: 'diplomatic',
    labelFr: 'Diplomatique',
    labelEn: 'Diplomatic',
    descFr: 'Constructif et orienté partenariat',
    descEn: 'Collaborative and partnership-oriented',
  },
  {
    id: 'firm',
    labelFr: 'Ferme',
    labelEn: 'Firm',
    descFr: 'Direct, clair et non-négociable',
    descEn: 'Direct, clear, and decisive',
  },
  {
    id: 'legal',
    labelFr: 'Juridique',
    labelEn: 'Legal',
    descFr: 'Formel avec motivation juridique',
    descEn: 'Formal with legal rationale',
  },
];

function getSeverityBadge(severity: RiskSeverity) {
  if (severity === 'CRITICAL') {
    return {
      cls: 'border-critical-border bg-critical-surface text-critical',
      icon: AlertOctagon,
    };
  }
  if (severity === 'MEDIUM') {
    return {
      cls: 'border-caution-border bg-caution-surface text-caution',
      icon: AlertTriangle,
    };
  }
  return {
    cls: 'border-safe-border bg-safe-surface text-safe',
    icon: CheckCircle2,
  };
}

export function NegotiationComposer({
  lang,
  report,
  selectedIds,
  onToggleSelect,
  onBack,
}: NegotiationComposerProps) {
  const [tone, setTone] = useState<NegotiationTone>('diplomatic');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [isDirty, setIsDirty] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [copiedClauseId, setCopiedClauseId] = useState<string | null>(null);

  const generated = useMemo(
    () =>
      generateNegotiationEmail({
        report,
        selectedFindingIds: selectedIds,
        tone,
        lang,
      }),
    [report, selectedIds, tone, lang]
  );

  useEffect(() => {
    setSubject(generated.subject);
    setBody(generated.body);
    setIsDirty(false);
  }, [generated]);

  const activeFindings: RiskFinding[] = useMemo(() => {
    const selectedSet = new Set(selectedIds);
    const chosen = report.findings.filter((f) => selectedSet.has(f.id));
    if (chosen.length > 0) return chosen;
    const criticals = report.findings.filter((f) => f.severity === 'CRITICAL');
    return criticals.length > 0 ? criticals : report.findings.slice(0, 3);
  }, [report.findings, selectedIds]);

  const handleCopyEmail = async () => {
    const fullText = `${lang === 'fr' ? 'Objet' : 'Subject'}: ${subject}\n\n${body}`;
    try {
      await navigator.clipboard.writeText(fullText);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2200);
    } catch {
      // Fallback for non-HTTPS contexts
      const area = document.createElement('textarea');
      area.value = fullText;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2200);
    }
  };

  const handleCopyClause = async (finding: RiskFinding) => {
    const text = finding.suggestedRedline;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
    }
    setCopiedClauseId(finding.id);
    window.setTimeout(() => {
      setCopiedClauseId((curr) => (curr === finding.id ? null : curr));
    }, 2000);
  };

  const handleResetDraft = () => {
    setSubject(generated.subject);
    setBody(generated.body);
    setIsDirty(false);
  };

  const mailtoHref = useMemo(() => {
    const encodedSubject = encodeURIComponent(subject);
    const encodedBody = encodeURIComponent(body);
    return `mailto:?subject=${encodedSubject}&body=${encodedBody}`;
  }, [subject, body]);

  return (
    <div className="flex min-h-screen flex-col bg-alabaster text-obsidian">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="print:hidden inline-flex h-8 items-center gap-1.5 rounded-md border border-hairline bg-surface px-2.5 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{lang === 'fr' ? 'Retour à l’audit' : 'Back to Audit'}</span>
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 shrink-0 text-obsidian" />
                <h1 className="truncate text-sm font-semibold tracking-tight text-obsidian sm:text-base">
                  {lang === 'fr'
                    ? 'Compositeur de Négociation & Redlines'
                    : 'Negotiation & Redline Composer'}
                </h1>
              </div>
              <p className="truncate text-xs text-ink-subtle">
                {report.fileName} ·{' '}
                <span className="tabular-nums">
                  {activeFindings.length}{' '}
                  {lang === 'fr'
                    ? activeFindings.length > 1
                      ? 'clauses incluses'
                      : 'clause incluse'
                    : activeFindings.length === 1
                      ? 'clause included'
                      : 'clauses included'}
                </span>
              </p>
            </div>
          </div>

          {/* Action Bar */}
          <div className="print:hidden flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyEmail}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-obsidian px-3 text-xs font-medium text-surface transition-colors duration-150 hover:bg-obsidian-hover"
            >
              {copiedEmail ? (
                <>
                  <Check className="h-3.5 w-3.5 text-safe-border-strong" />
                  <span>{lang === 'fr' ? 'Email copié' : 'Email Copied'}</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>{lang === 'fr' ? 'Copier l’email' : 'Copy Email'}</span>
                </>
              )}
            </button>

            <a
              href={mailtoHref}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>{lang === 'fr' ? 'Ouvrir mailto:' : 'Open mailto:'}</span>
            </a>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {lang === 'fr' ? 'Imprimer / PDF' : 'Print / PDF'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main 2-Column Layout: 30% Clause Checklist / 70% Composer + Redlines */}
      <div className="mx-auto grid w-full max-w-[1500px] flex-1 grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[30%_70%]">
        {/* LEFT COLUMN (30%): Clause Checklist */}
        <aside className="print:hidden space-y-3">
          <div className="rounded-lg border border-hairline bg-surface">
            <div className="flex items-center justify-between border-b border-hairline bg-alabaster px-4 py-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                {lang === 'fr' ? 'Clauses à négocier' : 'Clauses to Negotiate'}
              </h2>
              <span className="font-mono text-xs font-semibold text-obsidian tabular-nums">
                {selectedIds.length}/{report.findings.length}
              </span>
            </div>

            {selectedIds.length === 0 && (
              <div className="border-b border-caution-border bg-caution-surface px-4 py-2 text-xs text-caution-strong">
                {lang === 'fr'
                  ? 'Aucune clause cochée : les clauses critiques prioritaires sont incluses par défaut.'
                  : 'No clauses checked: top critical findings are included by default.'}
              </div>
            )}

            <div className="divide-y divide-hairline">
              {report.findings.map((finding) => {
                const isChecked = selectedIds.includes(finding.id);
                const sev = getSeverityBadge(finding.severity);
                const SevIcon = sev.icon;

                return (
                  <label
                    key={finding.id}
                    className={`flex cursor-pointer items-start gap-3 px-4 py-3 transition-colors duration-150 hover:bg-alabaster ${
                      isChecked ? 'bg-alabaster' : ''
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => onToggleSelect(finding.id)}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-border-muted accent-obsidian"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-semibold ${sev.cls}`}
                        >
                          <SevIcon className="h-2.5 w-2.5" />
                          {finding.severity}
                        </span>
                        <span className="font-mono text-xs text-ink-muted">
                          {finding.articleRef}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-medium leading-snug text-obsidian">
                        {finding.title}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-subtle tabular-nums">
                        {finding.financialExposure}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        </aside>

        {/* RIGHT COLUMN (70%): Tone Control + Email Composer + Integrated Redline Diffs */}
        <section className="space-y-6">
          {/* Email Composer Card */}
          <div className="rounded-lg border border-hairline bg-surface">
            {/* Segmented Tone Control Header */}
            <div className="flex flex-col justify-between gap-3 border-b border-hairline bg-alabaster px-5 py-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                  {lang === 'fr' ? 'Ton de la négociation' : 'Negotiation Tone'}
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {lang === 'fr'
                    ? TONES.find((t) => t.id === tone)?.descFr
                    : TONES.find((t) => t.id === tone)?.descEn}
                </p>
              </div>

              <div className="print:hidden flex items-center gap-2">
                <div
                  role="tablist"
                  className="inline-flex rounded-md border border-hairline bg-stonebg p-0.5"
                >
                  {TONES.map((item) => {
                    const isActive = tone === item.id;
                    return (
                      <button
                        key={item.id}
                        role="tab"
                        aria-selected={isActive}
                        type="button"
                        onClick={() => setTone(item.id)}
                        className={`rounded px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                          isActive
                            ? 'bg-surface text-obsidian shadow-sm'
                            : 'text-ink-subtle hover:text-obsidian'
                        }`}
                      >
                        {lang === 'fr' ? item.labelFr : item.labelEn}
                      </button>
                    );
                  })}
                </div>

                {isDirty && (
                  <button
                    type="button"
                    onClick={handleResetDraft}
                    title={lang === 'fr' ? 'Réinitialiser le brouillon' : 'Reset draft'}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-hairline bg-surface px-2.5 text-xs font-medium text-ink-subtle hover:bg-stonebg hover:text-obsidian"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">
                      {lang === 'fr' ? 'Réinitialiser' : 'Reset'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Editable Subject & Body */}
            <div className="space-y-4 p-5">
              <div>
                <label
                  htmlFor="negotiation-subject"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted"
                >
                  {lang === 'fr' ? 'Objet de l’email' : 'Email Subject'}
                </label>
                <input
                  id="negotiation-subject"
                  type="text"
                  value={subject}
                  onChange={(e) => {
                    setSubject(e.target.value);
                    setIsDirty(true);
                  }}
                  className="mt-1.5 w-full rounded-md border border-hairline bg-alabaster px-3 py-2 text-sm font-medium text-obsidian transition-colors duration-150 focus:border-obsidian focus:bg-surface"
                />
              </div>

              <div>
                <label
                  htmlFor="negotiation-body"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted"
                >
                  {lang === 'fr' ? 'Corps du message' : 'Message Body'}
                </label>
                <textarea
                  id="negotiation-body"
                  rows={13}
                  value={body}
                  onChange={(e) => {
                    setBody(e.target.value);
                    setIsDirty(true);
                  }}
                  className="mt-1.5 w-full resize-y rounded-md border border-hairline bg-alabaster px-3.5 py-3 text-[13px] leading-relaxed text-obsidian transition-colors duration-150 focus:border-obsidian focus:bg-surface"
                />
              </div>
            </div>
          </div>

          {/* Integrated Redline Diff Per Selected Clause */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                {lang === 'fr'
                  ? `Comparatif Redline par clause (${activeFindings.length})`
                  : `Clause-by-Clause Redline Diff (${activeFindings.length})`}
              </h2>
              <span className="text-xs text-ink-muted">
                {lang === 'fr'
                  ? 'Prêt à copier-coller dans Word / Google Docs'
                  : 'Ready to paste into Word / Google Docs'}
              </span>
            </div>

            {activeFindings.map((finding) => {
              const sev = getSeverityBadge(finding.severity);
              const isCopied = copiedClauseId === finding.id;

              return (
                <div
                  key={finding.id}
                  className="overflow-hidden rounded-lg border border-hairline bg-surface"
                >
                  {/* Clause Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-alabaster px-4 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-xs font-semibold ${sev.cls}`}
                      >
                        {finding.articleRef}
                      </span>
                      <h3 className="text-xs font-semibold text-obsidian">
                        {finding.title}
                      </h3>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyClause(finding)}
                      className="print:hidden inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3 w-3 text-safe" />
                          <span className="text-safe">
                            {lang === 'fr' ? 'Copié' : 'Copied'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3 text-ink-subtle" />
                          <span>
                            {lang === 'fr' ? 'Copier la rédaction' : 'Copy Redline'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Redline Diff Body: Actuel (critical-surface strikethrough) -> Proposé (safe-surface) */}
                  <div className="grid grid-cols-1 divide-y divide-hairline md:grid-cols-2 md:divide-x md:divide-y-0">
                    {/* Actuel / Current */}
                    <div className="bg-critical-surface/60 p-4">
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold uppercase tracking-wider text-critical">
                          {lang === 'fr' ? 'Actuel' : 'Current'}
                        </span>
                        {!finding.isMissingClause && (
                          <span className="font-mono text-xs text-critical-strong tabular-nums">
                            P.{finding.page} · §{finding.paragraph}
                          </span>
                        )}
                      </div>
                      {finding.isMissingClause || !finding.exactQuote ? (
                        <p className="text-xs italic text-critical-strong">
                          {lang === 'fr'
                            ? 'Clause actuellement absente du document.'
                            : 'Clause currently absent from the contract.'}
                        </p>
                      ) : (
                        <p className="text-xs leading-relaxed text-critical-strong line-through decoration-critical/70">
                          {finding.exactQuote}
                        </p>
                      )}
                    </div>

                    {/* Proposé / Proposed */}
                    <div className="bg-safe-surface/70 p-4">
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold uppercase tracking-wider text-safe">
                          {lang === 'fr' ? 'Proposé' : 'Proposed'}
                        </span>
                        <span className="font-mono text-xs text-safe-accent">
                          {lang === 'fr' ? 'Équilibré' : 'Balanced'}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-safe-strong">
                        {finding.suggestedRedline}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Permanent Subtle Anti-UPL Legal Disclaimer Footer */}
      <footer className="border-t border-hairline bg-surface px-4 py-2.5 text-center text-xs leading-relaxed text-ink-muted">
        {lang === 'fr'
          ? 'Avertissement : ClauseGuard IA fournit une analyse informative et une aide à la rédaction contractuelle. Cet outil ne constitue pas un conseil juridique au sens de la loi du 31 décembre 1971 et ne remplace pas un avocat inscrit au barreau.'
          : 'Disclaimer: ClauseGuard IA provides informational contract analysis and drafting assistance. This tool does not constitute legal advice or legal representation and does not replace a licensed attorney.'}
      </footer>
    </div>
  );
}
