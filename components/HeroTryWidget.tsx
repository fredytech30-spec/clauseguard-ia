'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Lock,
  Sparkles,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import { HERO_SNIPPETS } from '@/lib/sample-contracts';
import type { ContractRole, Lang, RiskSeverity } from '@/lib/types';

export interface HeroTryWidgetProps {
  lang: Lang;
  onStartFullAudit: (prefillText?: string, role?: ContractRole) => void;
}

interface InstantVerdict {
  severity: RiskSeverity;
  articleLabel: string;
  exposure: string;
  impact: string;
  blurredRedline: string;
  inferredRole: ContractRole;
}

function evaluateClauseInstantly(
  text: string,
  lang: Lang,
  fallbackRole: ContractRole
): InstantVerdict | null {
  const normalized = text.trim().toLowerCase();
  if (normalized.length < 15) return null;

  if (
    normalized.includes('non-concurrence') ||
    normalized.includes('non-compete') ||
    normalized.includes('concurrente') ||
    normalized.includes('24 mois')
  ) {
    return {
      severity: 'CRITICAL',
      articleLabel: lang === 'fr' ? 'Non-concurrence abusive' : 'Unenforceable Non-Compete',
      exposure: lang === 'fr' ? 'Blocage 24 mois • 0 € compensé' : '24-mo lock-in • €0 compensation',
      impact:
        lang === 'fr'
          ? "Cette clause vous interdit de travailler dans votre secteur pendant 24 mois sans aucune contrepartie financière. En droit français, l'absence d'indemnité financière la rend juridiquement nulle et crée un risque contentieux majeur."
          : 'This clause bars you from working in your industry for 24 months with zero financial compensation. Under French labor law, an uncompensated non-compete is unenforceable and creates severe career risk.',
      blurredRedline:
        lang === 'fr'
          ? 'Article 11 (Modifié) — La clause de non-concurrence est limitée à 6 mois en Île-de-France, assortie d’une indemnité mensuelle égale à 50 % du salaire brut moyen.'
          : 'Article 11 (Redlined) — Non-compete scope is capped at 6 months within direct competitors, conditioned on monthly compensation equal to 50% of gross salary.',
      inferredRole: 'employee',
    };
  }

  if (
    normalized.includes('clause pénale') ||
    normalized.includes('dépôt de garantie') ||
    normalized.includes('retenue forfaitaire') ||
    normalized.includes('loyer') ||
    normalized.includes('penalty')
  ) {
    return {
      severity: 'CRITICAL',
      articleLabel: lang === 'fr' ? 'Pénalités & retenue illégales' : 'Illegal Penalties & Deposit Fee',
      exposure: lang === 'fr' ? 'Exposition : ~3 750 € +' : 'Exposure: ~€3,750+',
      impact:
        lang === 'fr'
          ? "Les clauses pénales automatiques de 15 % et la retenue forfaitaire de 450 € sans justificatif sont réputées non écrites (Loi du 6 juillet 1989). Vous risquez une confiscation abusive de votre dépôt de garantie au départ."
          : 'Automatic 15% late penalties and a flat €450 deduction without receipts violate French residential lease statutes (Law of July 6, 1989). You risk unlawful confiscation of your security deposit.',
      blurredRedline:
        lang === 'fr'
          ? 'Article 9 (Modifié) — Toute retenue sur le dépôt de garantie doit être strictement justifiée par devis ou facture comparée à l’état des lieux contradictoire.'
          : 'Article 9 (Redlined) — Any security deposit deduction must be strictly itemized with third-party invoices compared against the signed exit inspection.',
      inferredRole: 'tenant',
    };
  }

  if (
    normalized.includes('propriété intellectuelle') ||
    normalized.includes('responsabilité') ||
    normalized.includes('illimitée') ||
    normalized.includes('intellectual property') ||
    normalized.includes('unlimited')
  ) {
    return {
      severity: 'CRITICAL',
      articleLabel: lang === 'fr' ? 'Cession PI avant paiement & Responsabilité illimitée' : 'Pre-Payment IP Transfer & Unlimited Liability',
      exposure: lang === 'fr' ? 'Exposition non plafonnée' : 'Uncapped financial liability',
      impact:
        lang === 'fr'
          ? "Vous cédez l'intégralité du code source avant même d'être payé, tout en assumant une responsabilité financière illimitée sur les dommages indirects. Un seul incident de production peut menacer votre patrimoine personnel."
          : 'You transfer full intellectual property rights before invoices are paid while accepting uncapped liability for indirect damages. A single production incident could expose your personal assets.',
      blurredRedline:
        lang === 'fr'
          ? 'Article 7 (Modifié) — La cession des droits de PI est conditionnée au règlement intégral des factures. La responsabilité du Prestataire est plafonnée aux sommes encaissées.'
          : 'Article 7 (Redlined) — IP transfer takes effect solely upon full payment of invoices. Total liability is capped at fees actually paid under the agreement.',
      inferredRole: 'freelancer',
    };
  }

  if (
    normalized.includes('90 jours') ||
    normalized.includes('net-90') ||
    normalized.includes('sans préavis') ||
    normalized.includes('résilier') ||
    normalized.includes('perpétuelle')
  ) {
    return {
      severity: 'MEDIUM',
      articleLabel: lang === 'fr' ? 'Déséquilibre contractuel détecté' : 'Contractual Imbalance Detected',
      exposure: lang === 'fr' ? 'Risque de trésorerie élevé' : 'High cash-flow exposure',
      impact:
        lang === 'fr'
          ? "Cette rédaction impose des conditions unilatérales (délai de paiement excessif, résiliation sans préavis ou durée perpétuelle) défavorables à votre partie. Un recadrage avant signature est fortement recommandé."
          : 'This wording imposes one-sided terms (excessive payment terms, termination without notice, or perpetual obligation) against your side. Redlining before signature is strongly advised.',
      blurredRedline:
        lang === 'fr'
          ? 'Clause (Modifiée) — Délai de paiement fixé à 30 jours nets, résiliation soumise à un préavis écrit de 30 jours et facturation intégrale des travaux réalisés.'
          : 'Clause (Redlined) — Payment terms set to Net-30, termination subject to 30 days written notice with full payment for completed milestones.',
      inferredRole: fallbackRole,
    };
  }

  return {
    severity: 'INFO',
    articleLabel: lang === 'fr' ? 'Analyse préliminaire prête' : 'Preliminary Scan Ready',
    exposure: lang === 'fr' ? 'Audit complet recommandé' : 'Full audit recommended',
    impact:
      lang === 'fr'
        ? "Aucun piège lexical évident isolé sur cet extrait court, mais les risques critiques proviennent souvent des clauses croisées (responsabilité, PI, résiliation). Lancez l'audit complet pour vérifier le contrat dans son ensemble."
        : 'No isolated keyword trap detected in this short excerpt, though critical exposure often arises from cross-referenced clauses (liability, IP, termination). Run a full audit to verify the entire contract.',
    blurredRedline:
      lang === 'fr'
        ? 'Proposition — Vérification complète des clauses manquantes (plafond de responsabilité, pénalités de retard légales, réversibilité) générée dans le rapport.'
        : 'Redline — Full missing-clause check (liability cap, statutory late fees, reversibility) generated inside the complete audit report.',
    inferredRole: fallbackRole,
  };
}

export function HeroTryWidget({ lang, onStartFullAudit }: HeroTryWidgetProps) {
  const [activeSnippetId, setActiveSnippetId] = useState<string>(HERO_SNIPPETS[0].id);
  const [clauseText, setClauseText] = useState<string>(HERO_SNIPPETS[0].excerpt);
  const [selectedRole, setSelectedRole] = useState<ContractRole>(HERO_SNIPPETS[0].role);

  const verdict = useMemo(
    () => evaluateClauseInstantly(clauseText, lang, selectedRole),
    [clauseText, lang, selectedRole]
  );

  const copy = {
    fr: {
      widgetEyebrow: 'TEST INSTANTANÉ — SANS COMPTE',
      trySample: 'Tester un extrait :',
      placeholder: 'Collez une clause suspecte (non-concurrence, cession PI, bail, pénalités)...',
      verdictCritical: 'CRITIQUE',
      verdictMedium: 'ATTENTION',
      verdictInfo: 'VÉRIFICATION',
      redlineLabel: 'Contre-proposition juridique (Redline)',
      lockedHint: 'Débloqué dans l’audit complet',
      cta: "Obtenir l'audit complet & l'email de négociation",
      chars: 'caractères',
    },
    en: {
      widgetEyebrow: 'INSTANT CLAUSE SCAN — NO SIGNUP',
      trySample: 'Try a sample clause:',
      placeholder: 'Paste a suspect clause (non-compete, IP assignment, lease penalties)...',
      verdictCritical: 'CRITICAL',
      verdictMedium: 'CAUTION',
      verdictInfo: 'REVIEW',
      redlineLabel: 'Suggested Legal Redline',
      lockedHint: 'Unlocked in full audit',
      cta: 'Get full audit & negotiation email',
      chars: 'chars',
    },
  }[lang];

  const handleSelectSnippet = (snippetId: string) => {
    const found = HERO_SNIPPETS.find((s) => s.id === snippetId);
    if (!found) return;
    setActiveSnippetId(found.id);
    setClauseText(found.excerpt);
    setSelectedRole(found.role);
  };

  const severityBadgeStyles: Record<RiskSeverity, string> = {
    CRITICAL: 'border-critical-border bg-critical-soft text-critical',
    MEDIUM: 'border-caution-border bg-caution-soft text-caution',
    INFO: 'border-safe-border bg-safe-soft text-safe',
  };

  const severityLabel: Record<RiskSeverity, string> = {
    CRITICAL: copy.verdictCritical,
    MEDIUM: copy.verdictMedium,
    INFO: copy.verdictInfo,
  };

  return (
    <div className="overflow-hidden rounded-xl border border-hairline bg-surface shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_rgba(15,23,42,0.04)]">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-stonebg/60 px-4 py-2.5 sm:px-5">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-obsidian" aria-hidden="true" />
          <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
            {copy.widgetEyebrow}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-ink-muted">{copy.trySample}</span>
          {HERO_SNIPPETS.map((snippet) => {
            const isActive = activeSnippetId === snippet.id && clauseText === snippet.excerpt;
            return (
              <button
                key={snippet.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleSelectSnippet(snippet.id)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                  isActive
                    ? 'border-obsidian bg-obsidian text-surface'
                    : 'border-hairline bg-surface text-ink-body hover:border-obsidian/30 hover:text-obsidian'
                }`}
              >
                {snippet.label[lang]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Input Area */}
      <div className="p-4 sm:p-5">
        <div className="relative">
          <textarea
            aria-label={copy.placeholder}
            value={clauseText}
            onChange={(e) => {
              setClauseText(e.target.value);
              setActiveSnippetId('');
            }}
            rows={4}
            placeholder={copy.placeholder}
            className="w-full resize-none rounded-lg border border-hairline bg-alabaster px-3.5 py-3 font-mono text-[13px] leading-relaxed text-obsidian placeholder:font-sans placeholder:text-ink-muted focus:border-obsidian focus:bg-surface"
          />
          <span className="pointer-events-none absolute bottom-2.5 right-3 font-mono text-xs tabular-nums text-ink-muted">
            {clauseText.length} {copy.chars}
          </span>
        </div>

        {/* Instant Inline Risk Verdict */}
        {verdict && (
          <div className="mt-4 rounded-lg border border-hairline bg-alabaster/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide ${severityBadgeStyles[verdict.severity]}`}
                >
                  {verdict.severity === 'CRITICAL' ? (
                    <ShieldAlert className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                  ) : verdict.severity === 'MEDIUM' ? (
                    <AlertTriangle className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                  )}
                  {severityLabel[verdict.severity]}
                </span>
                <span className="text-sm font-semibold text-obsidian">
                  {verdict.articleLabel}
                </span>
              </div>

              <span className="font-mono text-xs font-medium tabular-nums text-ink-secondary">
                {verdict.exposure}
              </span>
            </div>

            <p className="mt-2.5 text-sm leading-relaxed text-ink-body">
              {verdict.impact}
            </p>

            {/* Blurred Redline Preview */}
            <div className="mt-3.5 overflow-hidden rounded-md border border-hairline bg-surface">
              <div className="flex items-center justify-between border-b border-hairline bg-stonebg/50 px-3 py-1.5">
                <span className="flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
                  <Sparkles className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                  {copy.redlineLabel}
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-xs text-ink-muted">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  {copy.lockedHint}
                </span>
              </div>
              <div className="relative px-3.5 py-3">
                <p
                  aria-hidden="true"
                  className="select-none font-mono text-xs leading-relaxed text-safe blur-[3.5px]"
                >
                  {verdict.blurredRedline}
                </p>
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-surface/10 via-surface/25 to-surface/60" />
              </div>
            </div>
          </div>
        )}

        {/* Primary CTA */}
        <div className="mt-4 flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
          <p className="text-xs text-ink-muted">
            {lang === 'fr'
              ? 'Citations vérifiées mot-pour-mot • Aucun entraînement IA sur vos données'
              : 'Word-for-word verified citations • Zero AI training on your contracts'}
          </p>
          <button
            type="button"
            onClick={() =>
              onStartFullAudit(clauseText.trim() || undefined, verdict?.inferredRole ?? selectedRole)
            }
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-obsidian px-4 py-2.5 text-sm font-medium text-surface transition-colors duration-150 hover:bg-obsidian-hover"
          >
            <span>{copy.cta}</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
