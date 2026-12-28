'use client';

import React, { useState } from 'react';
import {
  Check,
  Clock,
  FileCheck2,
  FileSearch,
  Lock,
  RotateCcw,
  Scale,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import {
  DEPOSIT_REQUIREMENT_OPTIONS,
  IP_ASSIGNMENT_TIMINGS,
  LIABILITY_CAP_MONTHS_OPTIONS,
  PAYMENT_TERMS_DAYS_OPTIONS,
  type CustomPlaybookPolicy,
  type DepositRequirementPct,
  type IpAssignmentTiming,
  type Lang,
  type LiabilityCapMonths,
  type PaymentTermsDays,
} from '@/lib/domain/types';
import {
  DEFAULT_PLAYBOOK_POLICY,
  PLAYBOOK_POLICY_PRESETS,
  buildCustomizedIpRedline,
  buildCustomizedLiabilityRedline,
  buildCustomizedPaymentRedline,
  countCustomizedPolicyRules,
  detectMatchingPreset,
  getIpTimingLabel,
  isDefaultPlaybookPolicy,
  summarizePlaybookPolicy,
} from '@/lib/domain/playbook-policy';
import { useToast } from '@/components/ToastProvider';

export interface PlaybookEditorProps {
  lang: Lang;
  policy: CustomPlaybookPolicy;
  onChangePolicy: (nextPolicy: CustomPlaybookPolicy) => void;
  onStartNewAudit?: () => void;
}

type PreviewAxis = 'liability' | 'payment' | 'ip';

export function PlaybookEditor({
  lang,
  policy,
  onChangePolicy,
  onStartNewAudit,
}: PlaybookEditorProps) {
  const [previewAxis, setPreviewAxis] = useState<PreviewAxis>('liability');
  const toast = useToast();

  const customizedCount = countCustomizedPolicyRules(policy);
  const isDefault = isDefaultPlaybookPolicy(policy);
  const summaryChips = summarizePlaybookPolicy(policy, lang);

  const commitPolicy = (
    updater: (current: CustomPlaybookPolicy) => CustomPlaybookPolicy
  ) => {
    const draft = updater(policy);
    const presetId = detectMatchingPreset(draft);
    onChangePolicy({
      ...draft,
      presetId,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleApplyPreset = (presetId: (typeof PLAYBOOK_POLICY_PRESETS)[number]['id']) => {
    const preset = PLAYBOOK_POLICY_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onChangePolicy({
      ...preset.policy,
      presetId: preset.id,
      updatedAt: new Date().toISOString(),
    });
    toast.success(
      lang === 'fr'
        ? `Profil « ${preset.name.fr} » activé pour les prochains audits.`
        : `Preset "${preset.name.en}" applied to upcoming audits.`
    );
  };

  const handleReset = () => {
    onChangePolicy({
      ...DEFAULT_PLAYBOOK_POLICY,
      updatedAt: new Date().toISOString(),
    });
    toast.info(
      lang === 'fr'
        ? 'Playbook réinitialisé aux seuils recommandés par défaut.'
        : 'Playbook reset to recommended default thresholds.'
    );
  };

  const copy = {
    fr: {
      eyebrow: 'PLAYBOOK STUDIO • RÈGLES JURIDIQUES PERSONNALISÉES',
      title: 'Calibrez vos seuils de tolérance contractuelle',
      subtitle:
        'Vos paramètres sont persistés localement et pilotent en temps réel le moteur déterministe, le prompt IA et les contre-propositions générées.',
      presetsTitle: 'Modèles rapides',
      reset: 'Réinitialiser',
      auditCta: 'Auditer avec ce Playbook',
      customizedBadge:
        customizedCount === 0
          ? 'Profil standard actif'
          : `${customizedCount} règle(s) personnalisée(s)`,
      liabilityTitle: '1. Plafond de responsabilité',
      liabilityDesc: 'Exposition maximale tolérée et qualification du risque.',
      capLabel: 'Plafond maximal accepté (mois d’honoraires)',
      indirectLabel: 'Exiger l’exclusion des dommages indirects',
      indirectDesc:
        'Rejette les clauses couvrant pertes de chiffre d’affaires ou préjudices commerciaux.',
      severityLabel: 'Sévérité si plafond dépassé ou illimité',
      paymentTitle: '2. Délais de paiement & Trésorerie',
      paymentDesc: 'Seuils BFR et acompte exigé sur vos prestations.',
      daysLabel: 'Délai maximal de règlement accepté',
      depositLabel: 'Acompte initial exigé à la signature',
      lateLabel: 'Exiger pénalités de retard légales (L.441-10)',
      lateDesc:
        'Inclut 3× taux légal et indemnité forfaitaire de 40 € dans les redlines.',
      ipTitle: '3. Propriété intellectuelle (PI)',
      ipDesc: 'Moment du transfert des droits et protection du savoir-faire.',
      timingLabel: 'Déclencheur du transfert des droits sur les livrables',
      bgIpLabel: 'Protéger les outils & briques préexistants (Background IP)',
      bgIpDesc:
        'Signale toute capture de votre socle technique ou librairies antérieures.',
      sideIpLabel: 'Protéger les projets personnels hors mission',
      sideIpDesc:
        'Maintient en alerte critique les clauses capturant les side-projects (CDI).',
      previewTitle: 'Aperçu en direct de la contre-proposition générée',
      previewHint: 'Injectée automatiquement dans vos audits et emails de négociation',
    },
    en: {
      eyebrow: 'PLAYBOOK STUDIO • CUSTOM LEGAL POLICY',
      title: 'Calibrate your contract risk thresholds',
      subtitle:
        'Saved locally in your browser. Immediately governs deterministic checks, AI prompt benchmarks, and generated redline counter-proposals.',
      presetsTitle: 'Quick Presets',
      reset: 'Reset defaults',
      auditCta: 'Audit with this Playbook',
      customizedBadge:
        customizedCount === 0
          ? 'Standard baseline active'
          : `${customizedCount} custom rule(s) active`,
      liabilityTitle: '1. Liability Cap & Damages',
      liabilityDesc: 'Maximum acceptable exposure and breach severity.',
      capLabel: 'Maximum acceptable cap (months of fees)',
      indirectLabel: 'Require indirect & consequential damages exclusion',
      indirectDesc:
        'Flags clauses exposing you to lost revenue or consequential business losses.',
      severityLabel: 'Severity when uncapped or cap exceeded',
      paymentTitle: '2. Payment Terms & Cashflow',
      paymentDesc: 'Working-capital ceiling and upfront deposit policy.',
      daysLabel: 'Maximum acceptable invoice payment window',
      depositLabel: 'Required upfront deposit upon signature',
      lateLabel: 'Require statutory late-payment penalties',
      lateDesc:
        'Embeds automatic late-payment interest and recovery indemnity in redlines.',
      ipTitle: '3. Intellectual Property (IP)',
      ipDesc: 'Rights transfer trigger and pre-existing toolkit protection.',
      timingLabel: 'IP assignment trigger on custom deliverables',
      bgIpLabel: 'Protect pre-existing tools & Background IP',
      bgIpDesc:
        'Flags any transfer of your generic libraries or pre-existing methodologies.',
      sideIpLabel: 'Protect personal side projects',
      sideIpDesc:
        'Keeps off-hours personal project capture flagged at Critical severity.',
      previewTitle: 'Live Counter-Proposal Redline Preview',
      previewHint: 'Automatically injected into audit findings and negotiation emails',
    },
  }[lang];

  const previewText =
    previewAxis === 'liability'
      ? buildCustomizedLiabilityRedline(policy, lang)
      : previewAxis === 'payment'
        ? buildCustomizedPaymentRedline(policy, lang)
        : buildCustomizedIpRedline(policy, lang);

  return (
    <section className="mt-6 space-y-5" aria-label="Playbook Studio">
      {/* Studio Summary Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-lg border border-hairline bg-surface p-5 lg:flex-row lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              {copy.eyebrow}
            </span>
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                customizedCount > 0
                  ? 'border-caution-border bg-caution-soft text-caution-ink'
                  : 'border-safe-border bg-safe-soft text-safe-ink'
              }`}
            >
              {copy.customizedBadge}
            </span>
          </div>
          <h2 className="mt-1.5 text-base font-semibold text-obsidian">
            {copy.title}
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-subtle">
            {copy.subtitle}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {summaryChips.map((chip) => (
              <span
                key={chip}
                className="inline-flex items-center rounded border border-hairline bg-alabaster px-2.5 py-1 font-mono text-xs font-medium text-obsidian tabular-nums"
              >
                {chip}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isDefault}
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copy.reset}</span>
          </button>

          {onStartNewAudit && (
            <button
              type="button"
              onClick={onStartNewAudit}
              className="inline-flex items-center gap-1.5 rounded-md bg-obsidian px-3.5 py-2 text-xs font-medium text-surface transition-colors duration-150 hover:bg-obsidian-hover"
            >
              <FileSearch className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{copy.auditCta}</span>
            </button>
          )}
        </div>
      </div>

      {/* Presets Strip */}
      <div className="rounded-lg border border-hairline bg-surface p-5">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-obsidian">
          <SlidersHorizontal className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
          <span>{copy.presetsTitle}</span>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {PLAYBOOK_POLICY_PRESETS.map((preset) => {
            const isSelected = policy.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleApplyPreset(preset.id)}
                className={`flex flex-col justify-between rounded-lg border p-3.5 text-left transition-colors duration-150 ${
                  isSelected
                    ? 'border-obsidian bg-alabaster ring-1 ring-obsidian'
                    : 'border-hairline bg-surface hover:bg-stonebg/50'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-obsidian">
                      {preset.name[lang]}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[11px] font-medium ${
                        isSelected
                          ? 'bg-obsidian text-surface'
                          : 'border border-hairline bg-alabaster text-ink-subtle'
                      }`}
                    >
                      {preset.badge[lang]}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink-subtle">
                    {preset.description[lang]}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3 Core Configurable Policy Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Card 1: Liability Cap */}
        <div className="flex flex-col justify-between rounded-lg border border-hairline bg-surface p-5">
          <div>
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-critical-border bg-critical-soft text-critical">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-obsidian">
                  {copy.liabilityTitle}
                </h3>
                <p className="mt-0.5 text-xs text-ink-subtle">{copy.liabilityDesc}</p>
              </div>
            </div>

            <div className="mt-4 space-y-4 border-t border-hairline pt-4">
              <div>
                <span className="block text-xs font-medium text-obsidian">
                  {copy.capLabel}
                </span>
                <div className="mt-2 grid grid-cols-4 gap-1.5" role="group" aria-label={copy.capLabel}>
                  {LIABILITY_CAP_MONTHS_OPTIONS.map((months: LiabilityCapMonths) => {
                    const active = policy.liability.maxCapMonths === months;
                    return (
                      <button
                        key={months}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          commitPolicy((curr) => ({
                            ...curr,
                            liability: { ...curr.liability, maxCapMonths: months },
                          }))
                        }
                        className={`rounded-md border px-2 py-1.5 font-mono text-xs font-semibold tabular-nums transition-colors duration-150 ${
                          active
                            ? 'border-obsidian bg-obsidian text-surface'
                            : 'border-hairline bg-alabaster text-obsidian hover:bg-stonebg'
                        }`}
                      >
                        {months} {lang === 'fr' ? 'm' : 'mo'}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-obsidian">
                  {copy.severityLabel}
                </span>
                <div className="mt-2 grid grid-cols-2 gap-1.5" role="group" aria-label={copy.severityLabel}>
                  {(['CRITICAL', 'MEDIUM'] as const).map((sev) => {
                    const active = policy.liability.violationSeverity === sev;
                    return (
                      <button
                        key={sev}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          commitPolicy((curr) => ({
                            ...curr,
                            liability: { ...curr.liability, violationSeverity: sev },
                          }))
                        }
                        className={`rounded-md border px-2.5 py-1.5 font-mono text-xs font-semibold transition-colors duration-150 ${
                          active
                            ? sev === 'CRITICAL'
                              ? 'border-critical bg-critical text-surface'
                              : 'border-caution bg-caution text-surface'
                            : 'border-hairline bg-alabaster text-obsidian hover:bg-stonebg'
                        }`}
                      >
                        {sev}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={policy.liability.requireIndirectDamagesExclusion}
                onClick={() =>
                  commitPolicy((curr) => ({
                    ...curr,
                    liability: {
                      ...curr.liability,
                      requireIndirectDamagesExclusion:
                        !curr.liability.requireIndirectDamagesExclusion,
                    },
                  }))
                }
                className="flex w-full items-start justify-between gap-3 rounded-md border border-hairline bg-alabaster p-3 text-left transition-colors duration-150 hover:border-obsidian/30"
              >
                <div>
                  <div className="text-xs font-semibold text-obsidian">
                    {copy.indirectLabel}
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-subtle">
                    {copy.indirectDesc}
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150 ${
                    policy.liability.requireIndirectDamagesExclusion
                      ? 'bg-obsidian'
                      : 'bg-hairline-strong'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-surface transition-transform duration-150 ${
                      policy.liability.requireIndirectDamagesExclusion
                        ? 'translate-x-4'
                        : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Card 2: Payment Terms */}
        <div className="flex flex-col justify-between rounded-lg border border-hairline bg-surface p-5">
          <div>
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-caution-border bg-caution-soft text-caution">
                <Clock className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-obsidian">
                  {copy.paymentTitle}
                </h3>
                <p className="mt-0.5 text-xs text-ink-subtle">{copy.paymentDesc}</p>
              </div>
            </div>

            <div className="mt-4 space-y-4 border-t border-hairline pt-4">
              <div>
                <span className="block text-xs font-medium text-obsidian">
                  {copy.daysLabel}
                </span>
                <div className="mt-2 grid grid-cols-4 gap-1.5" role="group" aria-label={copy.daysLabel}>
                  {PAYMENT_TERMS_DAYS_OPTIONS.map((days: PaymentTermsDays) => {
                    const active = policy.payment.maxPaymentDays === days;
                    return (
                      <button
                        key={days}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          commitPolicy((curr) => ({
                            ...curr,
                            payment: { ...curr.payment, maxPaymentDays: days },
                          }))
                        }
                        className={`rounded-md border px-2 py-1.5 font-mono text-xs font-semibold tabular-nums transition-colors duration-150 ${
                          active
                            ? 'border-obsidian bg-obsidian text-surface'
                            : 'border-hairline bg-alabaster text-obsidian hover:bg-stonebg'
                        }`}
                      >
                        {days} {lang === 'fr' ? 'j' : 'd'}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-obsidian">
                  {copy.depositLabel}
                </span>
                <div className="mt-2 grid grid-cols-4 gap-1.5" role="group" aria-label={copy.depositLabel}>
                  {DEPOSIT_REQUIREMENT_OPTIONS.map((pct: DepositRequirementPct) => {
                    const active = policy.payment.requireDepositPct === pct;
                    return (
                      <button
                        key={pct}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          commitPolicy((curr) => ({
                            ...curr,
                            payment: { ...curr.payment, requireDepositPct: pct },
                          }))
                        }
                        className={`rounded-md border px-2 py-1.5 font-mono text-xs font-semibold tabular-nums transition-colors duration-150 ${
                          active
                            ? 'border-obsidian bg-obsidian text-surface'
                            : 'border-hairline bg-alabaster text-obsidian hover:bg-stonebg'
                        }`}
                      >
                        {pct}%
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={policy.payment.requireLatePenaltyClause}
                onClick={() =>
                  commitPolicy((curr) => ({
                    ...curr,
                    payment: {
                      ...curr.payment,
                      requireLatePenaltyClause: !curr.payment.requireLatePenaltyClause,
                    },
                  }))
                }
                className="flex w-full items-start justify-between gap-3 rounded-md border border-hairline bg-alabaster p-3 text-left transition-colors duration-150 hover:border-obsidian/30"
              >
                <div>
                  <div className="text-xs font-semibold text-obsidian">
                    {copy.lateLabel}
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-subtle">
                    {copy.lateDesc}
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150 ${
                    policy.payment.requireLatePenaltyClause
                      ? 'bg-obsidian'
                      : 'bg-hairline-strong'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-surface transition-transform duration-150 ${
                      policy.payment.requireLatePenaltyClause
                        ? 'translate-x-4'
                        : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Card 3: Intellectual Property */}
        <div className="flex flex-col justify-between rounded-lg border border-hairline bg-surface p-5">
          <div>
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-safe-border bg-safe-soft text-safe">
                <Lock className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-obsidian">{copy.ipTitle}</h3>
                <p className="mt-0.5 text-xs text-ink-subtle">{copy.ipDesc}</p>
              </div>
            </div>

            <div className="mt-4 space-y-4 border-t border-hairline pt-4">
              <div>
                <span className="block text-xs font-medium text-obsidian">
                  {copy.timingLabel}
                </span>
                <div className="mt-2 space-y-1.5" role="group" aria-label={copy.timingLabel}>
                  {IP_ASSIGNMENT_TIMINGS.map((timing: IpAssignmentTiming) => {
                    const active = policy.ip.assignmentTiming === timing;
                    return (
                      <button
                        key={timing}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          commitPolicy((curr) => ({
                            ...curr,
                            ip: { ...curr.ip, assignmentTiming: timing },
                          }))
                        }
                        className={`flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-xs font-medium transition-colors duration-150 ${
                          active
                            ? 'border-obsidian bg-obsidian text-surface'
                            : 'border-hairline bg-alabaster text-obsidian hover:bg-stonebg'
                        }`}
                      >
                        <span>{getIpTimingLabel(timing, lang)}</span>
                        {active && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={policy.ip.protectBackgroundIp}
                onClick={() =>
                  commitPolicy((curr) => ({
                    ...curr,
                    ip: {
                      ...curr.ip,
                      protectBackgroundIp: !curr.ip.protectBackgroundIp,
                    },
                  }))
                }
                className="flex w-full items-start justify-between gap-3 rounded-md border border-hairline bg-alabaster p-3 text-left transition-colors duration-150 hover:border-obsidian/30"
              >
                <div>
                  <div className="text-xs font-semibold text-obsidian">
                    {copy.bgIpLabel}
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-subtle">
                    {copy.bgIpDesc}
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150 ${
                    policy.ip.protectBackgroundIp ? 'bg-obsidian' : 'bg-hairline-strong'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-surface transition-transform duration-150 ${
                      policy.ip.protectBackgroundIp ? 'translate-x-4' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={policy.ip.protectPersonalProjects}
                onClick={() =>
                  commitPolicy((curr) => ({
                    ...curr,
                    ip: {
                      ...curr.ip,
                      protectPersonalProjects: !curr.ip.protectPersonalProjects,
                    },
                  }))
                }
                className="flex w-full items-start justify-between gap-3 rounded-md border border-hairline bg-alabaster p-3 text-left transition-colors duration-150 hover:border-obsidian/30"
              >
                <div>
                  <div className="text-xs font-semibold text-obsidian">
                    {copy.sideIpLabel}
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-subtle">
                    {copy.sideIpDesc}
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150 ${
                    policy.ip.protectPersonalProjects
                      ? 'bg-obsidian'
                      : 'bg-hairline-strong'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-surface transition-transform duration-150 ${
                      policy.ip.protectPersonalProjects
                        ? 'translate-x-4'
                        : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Live Counter-Proposal Redline Preview */}
      <div className="rounded-lg border border-hairline bg-surface p-5">
        <div className="flex flex-col justify-between gap-3 border-b border-hairline pb-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-obsidian" aria-hidden="true" />
            <div>
              <h3 className="text-xs font-semibold text-obsidian">
                {copy.previewTitle}
              </h3>
              <p className="text-xs text-ink-muted">{copy.previewHint}</p>
            </div>
          </div>

          <div
            className="inline-flex rounded-md border border-hairline bg-stonebg p-0.5"
            role="tablist"
            aria-label={copy.previewTitle}
          >
            {(
              [
                {
                  id: 'liability',
                  fr: 'Responsabilité',
                  en: 'Liability',
                },
                {
                  id: 'payment',
                  fr: 'Paiement',
                  en: 'Payment',
                },
                {
                  id: 'ip',
                  fr: 'Propriété Int.',
                  en: 'IP Transfer',
                },
              ] as const
            ).map((tab) => {
              const active = previewAxis === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPreviewAxis(tab.id)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                    active
                      ? 'bg-surface text-obsidian shadow-sm'
                      : 'text-ink-subtle hover:text-obsidian'
                  }`}
                >
                  {lang === 'fr' ? tab.fr : tab.en}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-3 flex items-start gap-2.5 rounded-md border border-safe-border bg-safe-soft p-3.5">
          <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-safe" aria-hidden="true" />
          <p className="font-mono text-xs leading-relaxed text-safe-ink">
            {previewText}
          </p>
        </div>
      </div>
    </section>
  );
}
